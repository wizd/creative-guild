import type * as THREE from 'three';
import { computeSubsampleStride, linearToSrgbByte, parseHexRgb } from './model-viewer.ts';

export type SoftwareMeshData = {
  /** 9 floats per triangle: ax, ay, az, bx, by, bz, cx, cy, cz */
  positions: Float32Array;
  /** 3 floats per triangle: unit face normal nx, ny, nz */
  normals: Float32Array;
  /** 3 bytes per triangle: base sRGB r, g, b */
  colors: Uint8Array;
  /** Number of subsampled triangles stored */
  count: number;
};

export type SoftwareStageHandle = {
  reset: () => void;
  setWireframe: (on: boolean) => void;
  dispose: () => void;
};

const DEFAULT_MAX_SW_TRIANGLES = 14_000;
const FOV_RAD = (32 * Math.PI) / 180;

type TextureSampler = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  flipY: boolean;
};

function createTextureSampler(texture: THREE.Texture | null | undefined): TextureSampler | null {
  if (!texture || !texture.image || typeof document === 'undefined') return null;
  const img = texture.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
  const rawW = img.width || img.naturalWidth || 0;
  const rawH = img.height || img.naturalHeight || 0;
  if (!rawW || !rawH) return null;

  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
  const width = Math.max(1, Math.round(rawW * scale));
  const height = Math.max(1, Math.round(rawH * scale));

  try {
    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(texture.image as CanvasImageSource, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return { width, height, data: imageData.data, flipY: texture.flipY !== false };
  } catch {
    return null;
  }
}

function sampleTexture(sampler: TextureSampler, u: number, v: number): [number, number, number] {
  const wu = ((u % 1) + 1) % 1;
  const wv = ((v % 1) + 1) % 1;
  const px = Math.min(sampler.width - 1, Math.max(0, Math.floor(wu * sampler.width)));
  const py = Math.min(
    sampler.height - 1,
    Math.max(0, Math.floor((sampler.flipY ? 1 - wv : wv) * sampler.height)),
  );
  const idx = (py * sampler.width + px) * 4;
  return [sampler.data[idx], sampler.data[idx + 1], sampler.data[idx + 2]];
}

function getMaterialRgb(mat: unknown, fallback: [number, number, number]): [number, number, number] {
  if (mat && typeof mat === 'object' && 'color' in mat) {
    const c = (mat as { color?: { r: number; g: number; b: number } }).color;
    if (c && typeof c.r === 'number' && typeof c.g === 'number' && typeof c.b === 'number') {
      return [linearToSrgbByte(c.r), linearToSrgbByte(c.g), linearToSrgbByte(c.b)];
    }
  }
  return fallback;
}

function writeFaceNormal(
  positions: Float32Array,
  normals: Float32Array,
  triIdx: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
) {
  const p = triIdx * 9;
  positions[p] = ax;
  positions[p + 1] = ay;
  positions[p + 2] = az;
  positions[p + 3] = bx;
  positions[p + 4] = by;
  positions[p + 5] = bz;
  positions[p + 6] = cx;
  positions[p + 7] = cy;
  positions[p + 8] = cz;

  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;

  const n = triIdx * 3;
  normals[n] = nx;
  normals[n + 1] = ny;
  normals[n + 2] = nz;
}

/** Extracts uniformly subsampled triangles from a centered BufferGeometry (STL). */
export function extractTrianglesFromGeometry(
  geometry: THREE.BufferGeometry,
  colorHex: string,
  maxTriangles = DEFAULT_MAX_SW_TRIANGLES,
): SoftwareMeshData {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) {
    return { positions: new Float32Array(0), normals: new Float32Array(0), colors: new Uint8Array(0), count: 0 };
  }
  const index = geometry.getIndex();
  const totalTris = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
  if (totalTris <= 0) {
    return { positions: new Float32Array(0), normals: new Float32Array(0), colors: new Uint8Array(0), count: 0 };
  }

  const stride = computeSubsampleStride(totalTris, maxTriangles);
  const outCount = Math.min(totalTris, Math.floor(totalTris / stride));
  const positions = new Float32Array(outCount * 9);
  const normals = new Float32Array(outCount * 3);
  const colors = new Uint8Array(outCount * 3);
  const [r, g, b] = parseHexRgb(colorHex);

  for (let i = 0; i < outCount; i++) {
    const t = Math.min(totalTris - 1, Math.floor(i * stride));
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

    writeFaceNormal(
      positions,
      normals,
      i,
      posAttr.getX(i0),
      posAttr.getY(i0),
      posAttr.getZ(i0),
      posAttr.getX(i1),
      posAttr.getY(i1),
      posAttr.getZ(i1),
      posAttr.getX(i2),
      posAttr.getY(i2),
      posAttr.getZ(i2),
    );
    const c = i * 3;
    colors[c] = r;
    colors[c + 1] = g;
    colors[c + 2] = b;
  }

  return { positions, normals, colors, count: outCount };
}

/** Extracts uniformly subsampled world-space triangles with PBR/texture/vertex colors from a GLTF scene. */
export function extractTrianglesFromGltfScene(
  root: THREE.Object3D,
  fallbackColorHex: string,
  maxTriangles = DEFAULT_MAX_SW_TRIANGLES,
): SoftwareMeshData {
  root.updateMatrixWorld(true);
  const fallbackRgb = parseHexRgb(fallbackColorHex);

  type MeshEntry = { mesh: THREE.Mesh; triCount: number };
  const entries: MeshEntry[] = [];
  let totalTris = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    const idx = mesh.geometry.getIndex();
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    if (triCount > 0) {
      entries.push({ mesh, triCount });
      totalTris += triCount;
    }
  });

  if (totalTris === 0) {
    return { positions: new Float32Array(0), normals: new Float32Array(0), colors: new Uint8Array(0), count: 0 };
  }

  // Allocate per-mesh sample budgets so small detail parts stay visible alongside dense meshes.
  const budgets = entries.map((e) => {
    if (totalTris <= maxTriangles) return e.triCount;
    return Math.min(e.triCount, Math.max(1, Math.round((e.triCount / totalTris) * maxTriangles)));
  });
  const totalOut = budgets.reduce((sum, n) => sum + n, 0);

  const positions = new Float32Array(totalOut * 9);
  const normals = new Float32Array(totalOut * 3);
  const colors = new Uint8Array(totalOut * 3);

  const samplerCache = new Map<unknown, TextureSampler | null>();
  const getSampler = (mat: unknown): TextureSampler | null => {
    if (!mat || typeof mat !== 'object' || !('map' in mat)) return null;
    const tex = (mat as { map?: THREE.Texture | null }).map;
    if (!tex) return null;
    if (!samplerCache.has(tex)) {
      samplerCache.set(tex, createTextureSampler(tex));
    }
    return samplerCache.get(tex) ?? null;
  };

  let cursor = 0;

  for (let mIdx = 0; mIdx < entries.length; mIdx++) {
    const { mesh, triCount } = entries[mIdx];
    const budget = budgets[mIdx];
    const stride = computeSubsampleStride(triCount, budget);

    const geom = mesh.geometry;
    const posAttr = geom.getAttribute('position');
    const uvAttr = geom.getAttribute('uv');
    const colAttr = geom.getAttribute('color');
    const index = geom.getIndex();
    const m = mesh.matrixWorld.elements;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = geom.groups;

    const pickMaterial = (triStartVertex: number) => {
      if (mats.length <= 1 || !groups.length) return mats[0];
      for (let g = 0; g < groups.length; g++) {
        const grp = groups[g];
        if (triStartVertex >= grp.start && triStartVertex < grp.start + grp.count) {
          return mats[grp.materialIndex ?? 0] ?? mats[0];
        }
      }
      return mats[0];
    };

    const transform = (x: number, y: number, z: number): [number, number, number] => [
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14],
    ];

    for (let i = 0; i < budget && cursor < totalOut; i++) {
      const t = Math.min(triCount - 1, Math.floor(i * stride));
      const vStart = t * 3;
      const i0 = index ? index.getX(vStart) : vStart;
      const i1 = index ? index.getX(vStart + 1) : vStart + 1;
      const i2 = index ? index.getX(vStart + 2) : vStart + 2;

      const [ax, ay, az] = transform(posAttr.getX(i0), posAttr.getY(i0), posAttr.getZ(i0));
      const [bx, by, bz] = transform(posAttr.getX(i1), posAttr.getY(i1), posAttr.getZ(i1));
      const [cx, cy, cz] = transform(posAttr.getX(i2), posAttr.getY(i2), posAttr.getZ(i2));

      writeFaceNormal(positions, normals, cursor, ax, ay, az, bx, by, bz, cx, cy, cz);

      const mat = pickMaterial(vStart);
      let [r, g, b] = getMaterialRgb(mat, fallbackRgb);

      if (uvAttr) {
        const sampler = getSampler(mat);
        if (sampler) {
          const u = (uvAttr.getX(i0) + uvAttr.getX(i1) + uvAttr.getX(i2)) / 3;
          const v = (uvAttr.getY(i0) + uvAttr.getY(i1) + uvAttr.getY(i2)) / 3;
          const [tr, tg, tb] = sampleTexture(sampler, u, v);
          r = Math.round((tr * r) / 255);
          g = Math.round((tg * g) / 255);
          b = Math.round((tb * b) / 255);
        }
      }

      if (colAttr) {
        const vr = linearToSrgbByte((colAttr.getX(i0) + colAttr.getX(i1) + colAttr.getX(i2)) / 3);
        const vg = linearToSrgbByte((colAttr.getY(i0) + colAttr.getY(i1) + colAttr.getY(i2)) / 3);
        const vb = linearToSrgbByte((colAttr.getZ(i0) + colAttr.getZ(i1) + colAttr.getZ(i2)) / 3);
        r = Math.round((vr * r) / 255);
        g = Math.round((vg * g) / 255);
        b = Math.round((vb * b) / 255);
      }

      const c = cursor * 3;
      colors[c] = r;
      colors[c + 1] = g;
      colors[c + 2] = b;
      cursor++;
    }
  }

  return { positions, normals, colors, count: cursor };
}

/**
 * Interactive Canvas 2D software 3D renderer (painter's algorithm + directional/hemisphere shading +
 * wireframe + pointer orbit drag + click-to-zoom wheel + ground grid).
 * Activates automatically whenever WebGL2 is unavailable or context is lost.
 */
export function createSoftware2DStage(
  host: HTMLElement,
  mesh: SoftwareMeshData,
  bounds: { size: [number, number, number]; radius: number },
  options: { gltfMode: boolean; label: string },
): SoftwareStageHandle {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', options.label);
  canvas.dataset.renderer = 'software-2d';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.touchAction = 'pan-y';
  canvas.style.cursor = 'grab';
  host.append(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    throw new Error('Canvas 2D context unavailable');
  }

  const { radius, size } = bounds;
  const { gltfMode } = options;

  // Match Three.js initial camera orientation exactly:
  // GLTF (Y-up): dir (0.68, 0.55, 1.0)
  // STL  (Z-up): dir (0.62, -1.0, 0.7)
  const initTheta = gltfMode ? Math.atan2(0.68, 1.0) : Math.atan2(-1.0, 0.62);
  const initPhi = gltfMode
    ? Math.asin(0.55 / Math.hypot(0.68, 0.55, 1.0))
    : Math.asin(0.7 / Math.hypot(0.62, -1.0, 0.7));
  const initDistance = radius * 4.2;

  let theta = initTheta;
  let phi = initPhi;
  let distance = initDistance;
  let wireframe = false;
  let enableZoom = false;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let disposed = false;

  // Pre-compute ground grid line endpoints in world space
  const cell = 10 ** Math.floor(Math.log10(Math.max(radius, 1e-6)));
  const span = cell * Math.ceil((radius * 5) / cell / 2) * 2;
  const divisions = Math.min(24, Math.max(2, Math.round(span / cell)));
  const halfSpan = span / 2;
  const step = span / divisions;
  const gridFloor = gltfMode ? -size[1] / 2 : -size[2] / 2;

  // Pre-allocated sort buffers to avoid GC churn during pointer drag
  const triCount = mesh.count;
  const order = new Int32Array(triCount);
  const depths = new Float32Array(triCount);
  const projX = new Float32Array(triCount * 3);
  const projY = new Float32Array(triCount * 3);
  const shade = new Float32Array(triCount);

  // Normalized key & fill light vectors in world space
  const keyRaw = gltfMode ? [1.2, 2.0, 1.5] : [-1.0, -1.2, 2.0];
  const keyLen = Math.hypot(keyRaw[0], keyRaw[1], keyRaw[2]);
  const lx = keyRaw[0] / keyLen;
  const ly = keyRaw[1] / keyLen;
  const lz = keyRaw[2] / keyLen;

  const fillRaw = gltfMode ? [-1.5, 0.8, -1.2] : [1.4, 1.0, 0.8];
  const fillLen = Math.hypot(fillRaw[0], fillRaw[1], fillRaw[2]);
  const fx = fillRaw[0] / fillLen;
  const fy = fillRaw[1] / fillLen;
  const fz = fillRaw[2] / fillLen;

  function getCameraBasis() {
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);
    const cosTheta = Math.cos(theta);
    const sinTheta = Math.sin(theta);

    let cx: number;
    let cy: number;
    let cz: number;
    let ux: number;
    let uy: number;
    let uz: number;

    if (gltfMode) {
      // Y-up spherical coordinates
      cx = distance * cosPhi * sinTheta;
      cy = distance * sinPhi;
      cz = distance * cosPhi * cosTheta;
      ux = 0;
      uy = 1;
      uz = 0;
    } else {
      // Z-up spherical coordinates
      cx = distance * cosPhi * cosTheta;
      cy = distance * cosPhi * sinTheta;
      cz = distance * sinPhi;
      ux = 0;
      uy = 0;
      uz = 1;
    }

    // forward points from camera toward origin
    const invD = 1 / (Math.hypot(cx, cy, cz) || 1);
    const fdx = -cx * invD;
    const fdy = -cy * invD;
    const fdz = -cz * invD;

    // right = normalize(forward x worldUp)
    let rx = fdy * uz - fdz * uy;
    let ry = fdz * ux - fdx * uz;
    let rz = fdx * uy - fdy * ux;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen;
    ry /= rLen;
    rz /= rLen;

    // camUp = right x forward
    const cux = ry * fdz - rz * fdy;
    const cuy = rz * fdx - rx * fdz;
    const cuz = rx * fdy - ry * fdx;

    return { cx, cy, cz, rx, ry, rz, cux, cuy, cuz, fdx, fdy, fdz };
  }

  function renderNow() {
    if (disposed || !ctx || width <= 0 || height <= 0) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const basis = getCameraBasis();
    const focal = height / 2 / Math.tan(FOV_RAD / 2);
    const halfW = width / 2;
    const halfH = height / 2;
    const near = radius / 50;

    const projectPoint = (wx: number, wy: number, wz: number): [number, number, number] | null => {
      const dx = wx - basis.cx;
      const dy = wy - basis.cy;
      const dz = wz - basis.cz;
      const z = dx * basis.fdx + dy * basis.fdy + dz * basis.fdz;
      if (z <= near) return null;
      const x = dx * basis.rx + dy * basis.ry + dz * basis.rz;
      const y = dx * basis.cux + dy * basis.cuy + dz * basis.cuz;
      const scale = focal / z;
      return [halfW + x * scale, halfH - y * scale, z];
    };

    // 1. Draw subtle ground reference grid
    ctx.lineWidth = 1;
    for (let i = 0; i <= divisions; i++) {
      const coord = -halfSpan + i * step;
      const isCenter = Math.abs(coord) < step * 0.1;
      ctx.strokeStyle = isCenter ? 'rgba(159, 211, 191, 0.45)' : 'rgba(60, 130, 112, 0.45)';

      const p1 = gltfMode
        ? projectPoint(coord, gridFloor, -halfSpan)
        : projectPoint(coord, -halfSpan, gridFloor);
      const p2 = gltfMode
        ? projectPoint(coord, gridFloor, halfSpan)
        : projectPoint(coord, halfSpan, gridFloor);
      if (p1 && p2) {
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();
      }

      const q1 = gltfMode
        ? projectPoint(-halfSpan, gridFloor, coord)
        : projectPoint(-halfSpan, coord, gridFloor);
      const q2 = gltfMode
        ? projectPoint(halfSpan, gridFloor, coord)
        : projectPoint(halfSpan, coord, gridFloor);
      if (q1 && q2) {
        ctx.beginPath();
        ctx.moveTo(q1[0], q1[1]);
        ctx.lineTo(q2[0], q2[1]);
        ctx.stroke();
      }
    }

    // 2. Project & shade triangles
    const pos = mesh.positions;
    const norm = mesh.normals;
    let visibleCount = 0;

    for (let i = 0; i < triCount; i++) {
      const p = i * 9;
      const d0x = pos[p] - basis.cx;
      const d0y = pos[p + 1] - basis.cy;
      const d0z = pos[p + 2] - basis.cz;
      const z0 = d0x * basis.fdx + d0y * basis.fdy + d0z * basis.fdz;
      if (z0 <= near) continue;

      const d1x = pos[p + 3] - basis.cx;
      const d1y = pos[p + 4] - basis.cy;
      const d1z = pos[p + 5] - basis.cz;
      const z1 = d1x * basis.fdx + d1y * basis.fdy + d1z * basis.fdz;
      if (z1 <= near) continue;

      const d2x = pos[p + 6] - basis.cx;
      const d2y = pos[p + 7] - basis.cy;
      const d2z = pos[p + 8] - basis.cz;
      const z2 = d2x * basis.fdx + d2y * basis.fdy + d2z * basis.fdz;
      if (z2 <= near) continue;

      const s0 = focal / z0;
      const s1 = focal / z1;
      const s2 = focal / z2;

      const idx3 = i * 3;
      projX[idx3] = halfW + (d0x * basis.rx + d0y * basis.ry + d0z * basis.rz) * s0;
      projY[idx3] = halfH - (d0x * basis.cux + d0y * basis.cuy + d0z * basis.cuz) * s0;
      projX[idx3 + 1] = halfW + (d1x * basis.rx + d1y * basis.ry + d1z * basis.rz) * s1;
      projY[idx3 + 1] = halfH - (d1x * basis.cux + d1y * basis.cuy + d1z * basis.cuz) * s1;
      projX[idx3 + 2] = halfW + (d2x * basis.rx + d2y * basis.ry + d2z * basis.rz) * s2;
      projY[idx3 + 2] = halfH - (d2x * basis.cux + d2y * basis.cuy + d2z * basis.cuz) * s2;

      // Two-sided normal aligned toward camera so DoubleSide surfaces render brightly
      let nx = norm[idx3];
      let ny = norm[idx3 + 1];
      let nz = norm[idx3 + 2];
      const camDot = nx * basis.fdx + ny * basis.fdy + nz * basis.fdz;
      if (camDot > 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }

      const upDot = gltfMode ? ny : nz;
      const hemi = 0.44 + 0.16 * upDot;
      const key = Math.max(0, nx * lx + ny * ly + nz * lz) * 0.56;
      const fill = Math.max(0, nx * fx + ny * fy + nz * fz) * 0.22;
      const rim = Math.max(0, -camDot) * 0.12;
      shade[i] = Math.min(1.22, Math.max(0.24, hemi + key + fill + rim));

      depths[i] = (z0 + z1 + z2) / 3;
      order[visibleCount++] = i;
    }

    // 3. Sort back-to-front (painter's algorithm)
    const activeOrder = order.subarray(0, visibleCount);
    activeOrder.sort((a, b) => depths[b] - depths[a]);

    // 4. Rasterize
    const cols = mesh.colors;
    ctx.lineJoin = 'round';
    if (wireframe) {
      ctx.lineWidth = 0.75;
      for (let k = 0; k < visibleCount; k++) {
        const i = activeOrder[k];
        const idx3 = i * 3;
        const r = Math.min(255, Math.round(cols[idx3] * 0.85 + 45));
        const g = Math.min(255, Math.round(cols[idx3 + 1] * 0.85 + 45));
        const b = Math.min(255, Math.round(cols[idx3 + 2] * 0.85 + 45));
        ctx.strokeStyle = `rgba(${r},${g},${b},0.78)`;
        ctx.beginPath();
        ctx.moveTo(projX[idx3], projY[idx3]);
        ctx.lineTo(projX[idx3 + 1], projY[idx3 + 1]);
        ctx.lineTo(projX[idx3 + 2], projY[idx3 + 2]);
        ctx.closePath();
        ctx.stroke();
      }
    } else {
      ctx.lineWidth = 0.55;
      for (let k = 0; k < visibleCount; k++) {
        const i = activeOrder[k];
        const idx3 = i * 3;
        const s = shade[i];
        const r = Math.min(255, Math.round(cols[idx3] * s));
        const g = Math.min(255, Math.round(cols[idx3 + 1] * s));
        const b = Math.min(255, Math.round(cols[idx3 + 2] * s));
        const fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillStyle = fillStyle;
        ctx.strokeStyle = fillStyle;
        ctx.beginPath();
        ctx.moveTo(projX[idx3], projY[idx3]);
        ctx.lineTo(projX[idx3 + 1], projY[idx3 + 1]);
        ctx.lineTo(projX[idx3 + 2], projY[idx3 + 2]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  function scheduleRender() {
    if (rafId || disposed) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      renderNow();
    });
  }

  function resize() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    width = w;
    height = h;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    renderNow();
  }

  // Pointer orbit controls
  let dragging = false;
  let activePointerId: number | null = null;
  let lastX = 0;
  let lastY = 0;

  const onPointerDown = (e: PointerEvent) => {
    enableZoom = true;
    dragging = true;
    activePointerId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.style.cursor = 'grabbing';
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!dragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;

    const sensitivity = 0.008;
    theta -= dx * sensitivity;
    phi = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, phi + dy * sensitivity));
    scheduleRender();
  };

  const endDrag = (e: PointerEvent) => {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = null;
    canvas.style.cursor = 'grab';
  };

  const onPointerLeave = () => {
    if (!dragging) enableZoom = false;
  };

  const onWheel = (e: WheelEvent) => {
    if (!enableZoom) return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.1 : 1 / 1.1;
    distance = Math.max(radius * 1.4, Math.min(radius * 12, distance * factor));
    scheduleRender();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  // Render immediately without waiting for async ResizeObserver callback
  resize();

  return {
    reset() {
      theta = initTheta;
      phi = initPhi;
      distance = initDistance;
      renderNow();
    },
    setWireframe(on: boolean) {
      wireframe = on;
      renderNow();
    },
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endDrag);
      canvas.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.remove();
    },
  };
}
