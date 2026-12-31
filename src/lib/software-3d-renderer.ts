import type * as THREE from 'three';
import { computeSubsampleStride, linearToSrgbByte, parseHexRgb } from './model-viewer.ts';

type TextureSampler = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  flipY: boolean;
};

export type SoftwareMeshData = {
  /** 9 floats per triangle: ax, ay, az, bx, by, bz, cx, cy, cz */
  positions: Float32Array;
  /** 3 floats per triangle: unit face normal nx, ny, nz */
  normals: Float32Array;
  /** 3 bytes per triangle: base sRGB r, g, b */
  colors: Uint8Array;
  /** Optional 6 floats per triangle (u0,v0,u1,v1,u2,v2) when textures are present */
  uvs: Float32Array | null;
  /** Optional index into textures[] per triangle (-1 = untextured) */
  texIndices: Int16Array | null;
  /** Sampled texture buffers referenced by texIndices */
  textures: TextureSampler[];
  /** Number of triangles stored */
  count: number;
};

export type SoftwareStageHandle = {
  reset: () => void;
  setWireframe: (on: boolean) => void;
  dispose: () => void;
};

/** Keeps 100% of triangles for all typical CAD/GLB/STL models (up to 500k tris) with zero holes. */
const DEFAULT_MAX_SW_TRIANGLES = 500_000;
const MAX_WIREFRAME_TRIANGLES = 18_000;
const FOV_RAD = (32 * Math.PI) / 180;

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x11223344]).buffer)[0] === 0x44;

function packRgba(r: number, g: number, b: number, a = 255): number {
  if (IS_LITTLE_ENDIAN) {
    return (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
  }
  return (((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255)) >>> 0;
}

const BG_RGBA = packRgba(15, 91, 74, 255); // #0f5b4a
const GRID_MAJOR_RGBA = packRgba(110, 170, 150, 255);
const GRID_MINOR_RGBA = packRgba(45, 118, 99, 255);

function createTextureSampler(texture: THREE.Texture | null | undefined): TextureSampler | null {
  if (!texture || !texture.image || typeof document === 'undefined') return null;
  const img = texture.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
  const rawW = img.width || img.naturalWidth || 0;
  const rawH = img.height || img.naturalHeight || 0;
  if (!rawW || !rawH) return null;

  const maxDim = 512;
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

/** Extracts triangles from a centered BufferGeometry (STL). */
export function extractTrianglesFromGeometry(
  geometry: THREE.BufferGeometry,
  colorHex: string,
  maxTriangles = DEFAULT_MAX_SW_TRIANGLES,
): SoftwareMeshData {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      colors: new Uint8Array(0),
      uvs: null,
      texIndices: null,
      textures: [],
      count: 0,
    };
  }
  const index = geometry.getIndex();
  const totalTris = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
  if (totalTris <= 0) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      colors: new Uint8Array(0),
      uvs: null,
      texIndices: null,
      textures: [],
      count: 0,
    };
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

  return { positions, normals, colors, uvs: null, texIndices: null, textures: [], count: outCount };
}

/** Extracts world-space triangles with PBR/vertex colors and per-pixel texture maps from a GLTF scene. */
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
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      colors: new Uint8Array(0),
      uvs: null,
      texIndices: null,
      textures: [],
      count: 0,
    };
  }

  const budgets = entries.map((e) => {
    if (totalTris <= maxTriangles) return e.triCount;
    return Math.min(e.triCount, Math.max(1, Math.round((e.triCount / totalTris) * maxTriangles)));
  });
  const totalOut = budgets.reduce((sum, n) => sum + n, 0);

  // Collect all unique diffuse textures
  const textures: TextureSampler[] = [];
  const texIdMap = new Map<unknown, number>();
  const getTextureIndex = (mat: unknown): number => {
    if (!mat || typeof mat !== 'object' || !('map' in mat)) return -1;
    const tex = (mat as { map?: THREE.Texture | null }).map;
    if (!tex) return -1;
    const existing = texIdMap.get(tex);
    if (existing !== undefined) return existing;
    const sampler = createTextureSampler(tex);
    const id = sampler ? textures.push(sampler) - 1 : -1;
    texIdMap.set(tex, id);
    return id;
  };

  // Pre-scan materials so we only allocate UV arrays if at least one valid texture exists
  let hasAnyTexture = false;
  for (const { mesh } of entries) {
    if (!mesh.geometry.getAttribute('uv')) continue;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (getTextureIndex(mat) >= 0) hasAnyTexture = true;
    }
  }

  const positions = new Float32Array(totalOut * 9);
  const normals = new Float32Array(totalOut * 3);
  const colors = new Uint8Array(totalOut * 3);
  const uvs = hasAnyTexture ? new Float32Array(totalOut * 6) : null;
  const texIndices = hasAnyTexture ? new Int16Array(totalOut).fill(-1) : null;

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

      if (uvs && texIndices && uvAttr) {
        const texIdx = getTextureIndex(mat);
        if (texIdx >= 0) {
          texIndices[cursor] = texIdx;
          const u = cursor * 6;
          uvs[u] = uvAttr.getX(i0);
          uvs[u + 1] = uvAttr.getY(i0);
          uvs[u + 2] = uvAttr.getX(i1);
          uvs[u + 3] = uvAttr.getY(i1);
          uvs[u + 4] = uvAttr.getX(i2);
          uvs[u + 5] = uvAttr.getY(i2);
        }
      }

      cursor++;
    }
  }

  return { positions, normals, colors, uvs, texIndices, textures, count: cursor };
}

/**
 * Interactive Canvas 2D Software Z-Buffer 3D Renderer:
 * - O(N) typed-array depth buffer + scanline rasterizer (renders 100% of triangles solidly, zero holes)
 * - Perspective-correct per-pixel texture mapping for textured GLBs
 * - Two-sided hemisphere + key + fill + rim shading, depth-tested ground grid, wireframe toggle
 * - Adaptive resolution during drag for smooth interactive rotation, full crisp render on release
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

  // Match Three.js initial camera orientation exactly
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
  let cssW = 0;
  let cssH = 0;
  let rafId = 0;
  let disposed = false;
  let dragging = false;

  // Reusable Z-buffer & ImageData (allocated on resize or quality switch)
  let bufW = 0;
  let bufH = 0;
  let zBuf = new Float32Array(0);
  let imageData: ImageData | null = null;
  let colorBuf = new Uint32Array(0);
  let lowResCanvas: HTMLCanvasElement | null = null;
  let lowResCtx: CanvasRenderingContext2D | null = null;

  // Pre-compute ground grid geometry
  const cell = 10 ** Math.floor(Math.log10(Math.max(radius, 1e-6)));
  const span = cell * Math.ceil((radius * 5) / cell / 2) * 2;
  const divisions = Math.min(24, Math.max(2, Math.round(span / cell)));
  const halfSpan = span / 2;
  const gridStep = span / divisions;
  const gridFloor = gltfMode ? -size[1] / 2 : -size[2] / 2;

  // Normalized key & fill light directions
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

  function ensureBuffers(w: number, h: number) {
    if (bufW === w && bufH === h && imageData) return;
    bufW = w;
    bufH = h;
    zBuf = new Float32Array(w * h);
    imageData = new ImageData(w, h);
    colorBuf = new Uint32Array(imageData.data.buffer);
  }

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
      cx = distance * cosPhi * sinTheta;
      cy = distance * sinPhi;
      cz = distance * cosPhi * cosTheta;
      ux = 0;
      uy = 1;
      uz = 0;
    } else {
      cx = distance * cosPhi * cosTheta;
      cy = distance * cosPhi * sinTheta;
      cz = distance * sinPhi;
      ux = 0;
      uy = 0;
      uz = 1;
    }

    const invD = 1 / (Math.hypot(cx, cy, cz) || 1);
    const fdx = -cx * invD;
    const fdy = -cy * invD;
    const fdz = -cz * invD;

    let rx = fdy * uz - fdz * uy;
    let ry = fdz * ux - fdx * uz;
    let rz = fdx * uy - fdy * ux;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen;
    ry /= rLen;
    rz /= rLen;

    const cux = ry * fdz - rz * fdy;
    const cuy = rz * fdx - rx * fdz;
    const cuz = rx * fdy - ry * fdx;

    return { cx, cy, cz, rx, ry, rz, cux, cuy, cuz, fdx, fdy, fdz };
  }

  function drawLineZ(
    W: number,
    H: number,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    rgba: number,
  ) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
    if (steps <= 0 || steps > W + H) return;
    const sx = dx / steps;
    const sy = dy / steps;
    const sz = (z1 - z0) / steps;
    let x = x0;
    let y = y0;
    let z = z0;
    for (let i = 0; i <= steps; i++) {
      const px = x | 0;
      const py = y | 0;
      if (px >= 0 && px < W && py >= 0 && py < H) {
        const idx = py * W + px;
        if (z < zBuf[idx]) {
          zBuf[idx] = z;
          colorBuf[idx] = rgba;
        }
      }
      x += sx;
      y += sy;
      z += sz;
    }
  }

  function renderWireframe(W: number, H: number, basis: ReturnType<typeof getCameraBasis>) {
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0f5b4a';
    ctx.fillRect(0, 0, W, H);

    const focal = H / 2 / Math.tan(FOV_RAD / 2);
    const halfW = W / 2;
    const halfH = H / 2;
    const near = radius / 50;

    const project = (wx: number, wy: number, wz: number): [number, number] | null => {
      const dx = wx - basis.cx;
      const dy = wy - basis.cy;
      const dz = wz - basis.cz;
      const z = dx * basis.fdx + dy * basis.fdy + dz * basis.fdz;
      if (z <= near) return null;
      const s = focal / z;
      return [halfW + (dx * basis.rx + dy * basis.ry + dz * basis.rz) * s, halfH - (dx * basis.cux + dy * basis.cuy + dz * basis.cuz) * s];
    };

    // Grid
    ctx.lineWidth = 1;
    for (let i = 0; i <= divisions; i++) {
      const coord = -halfSpan + i * gridStep;
      ctx.strokeStyle = Math.abs(coord) < gridStep * 0.1 ? 'rgba(159, 211, 191, 0.45)' : 'rgba(60, 130, 112, 0.45)';
      const p1 = gltfMode ? project(coord, gridFloor, -halfSpan) : project(coord, -halfSpan, gridFloor);
      const p2 = gltfMode ? project(coord, gridFloor, halfSpan) : project(coord, halfSpan, gridFloor);
      if (p1 && p2) {
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();
      }
      const q1 = gltfMode ? project(-halfSpan, gridFloor, coord) : project(-halfSpan, coord, gridFloor);
      const q2 = gltfMode ? project(halfSpan, gridFloor, coord) : project(halfSpan, coord, gridFloor);
      if (q1 && q2) {
        ctx.beginPath();
        ctx.moveTo(q1[0], q1[1]);
        ctx.lineTo(q2[0], q2[1]);
        ctx.stroke();
      }
    }

    const pos = mesh.positions;
    const cols = mesh.colors;
    const stride = computeSubsampleStride(mesh.count, MAX_WIREFRAME_TRIANGLES);
    const drawCount = Math.min(mesh.count, Math.floor(mesh.count / stride));
    ctx.lineWidth = 0.8;

    for (let k = 0; k < drawCount; k++) {
      const i = Math.min(mesh.count - 1, Math.floor(k * stride));
      const p = i * 9;
      const a = project(pos[p], pos[p + 1], pos[p + 2]);
      const b = project(pos[p + 3], pos[p + 4], pos[p + 5]);
      const c = project(pos[p + 6], pos[p + 7], pos[p + 8]);
      if (!a || !b || !c) continue;
      const ci = i * 3;
      const r = Math.min(255, Math.round(cols[ci] * 0.85 + 45));
      const g = Math.min(255, Math.round(cols[ci + 1] * 0.85 + 45));
      const bl = Math.min(255, Math.round(cols[ci + 2] * 0.85 + 45));
      ctx.strokeStyle = `rgba(${r},${g},${bl},0.78)`;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.closePath();
      ctx.stroke();
    }
  }

  function renderNow(interactive = false) {
    if (disposed || !ctx || cssW <= 0 || cssH <= 0) return;

    const basis = getCameraBasis();

    if (wireframe) {
      renderWireframe(canvas.width, canvas.height, basis);
      return;
    }

    // Use half resolution during active drag on very dense meshes (>60k tris), full resolution on idle
    const useLowRes = interactive && mesh.count > 60_000;
    const W = useLowRes ? Math.max(160, Math.round(cssW * 0.5)) : canvas.width;
    const H = useLowRes ? Math.max(120, Math.round(cssH * 0.5)) : canvas.height;

    ensureBuffers(W, H);
    zBuf.fill(Infinity);
    colorBuf.fill(BG_RGBA);

    const focal = H / 2 / Math.tan(FOV_RAD / 2);
    const halfW = W / 2;
    const halfH = H / 2;
    const near = radius / 50;

    // 1. Depth-tested ground reference grid
    const projectGrid = (wx: number, wy: number, wz: number): [number, number, number] | null => {
      const dx = wx - basis.cx;
      const dy = wy - basis.cy;
      const dz = wz - basis.cz;
      const z = dx * basis.fdx + dy * basis.fdy + dz * basis.fdz;
      if (z <= near) return null;
      const s = focal / z;
      return [
        halfW + (dx * basis.rx + dy * basis.ry + dz * basis.rz) * s,
        halfH - (dx * basis.cux + dy * basis.cuy + dz * basis.cuz) * s,
        z,
      ];
    };

    for (let i = 0; i <= divisions; i++) {
      const coord = -halfSpan + i * gridStep;
      const rgba = Math.abs(coord) < gridStep * 0.1 ? GRID_MAJOR_RGBA : GRID_MINOR_RGBA;
      const p1 = gltfMode ? projectGrid(coord, gridFloor, -halfSpan) : projectGrid(coord, -halfSpan, gridFloor);
      const p2 = gltfMode ? projectGrid(coord, gridFloor, halfSpan) : projectGrid(coord, halfSpan, gridFloor);
      if (p1 && p2) drawLineZ(W, H, p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], rgba);

      const q1 = gltfMode ? projectGrid(-halfSpan, gridFloor, coord) : projectGrid(-halfSpan, coord, gridFloor);
      const q2 = gltfMode ? projectGrid(halfSpan, gridFloor, coord) : projectGrid(halfSpan, coord, gridFloor);
      if (q1 && q2) drawLineZ(W, H, q1[0], q1[1], q1[2], q2[0], q2[1], q2[2], rgba);
    }

    // 2. Z-buffer rasterize ALL triangles (zero subsampling holes!)
    const pos = mesh.positions;
    const norm = mesh.normals;
    const cols = mesh.colors;
    const uvs = mesh.uvs;
    const texIndices = mesh.texIndices;
    const textures = mesh.textures;
    const triCount = mesh.count;

    const { cx: camX, cy: camY, cz: camZ, rx, ry, rz, cux, cuy, cuz, fdx, fdy, fdz } = basis;

    for (let i = 0; i < triCount; i++) {
      const p = i * 9;
      const d0x = pos[p] - camX;
      const d0y = pos[p + 1] - camY;
      const d0z = pos[p + 2] - camZ;
      const z0 = d0x * fdx + d0y * fdy + d0z * fdz;
      if (z0 <= near) continue;

      const d1x = pos[p + 3] - camX;
      const d1y = pos[p + 4] - camY;
      const d1z = pos[p + 5] - camZ;
      const z1 = d1x * fdx + d1y * fdy + d1z * fdz;
      if (z1 <= near) continue;

      const d2x = pos[p + 6] - camX;
      const d2y = pos[p + 7] - camY;
      const d2z = pos[p + 8] - camZ;
      const z2 = d2x * fdx + d2y * fdy + d2z * fdz;
      if (z2 <= near) continue;

      const s0 = focal / z0;
      const s1 = focal / z1;
      const s2 = focal / z2;

      let x0 = halfW + (d0x * rx + d0y * ry + d0z * rz) * s0;
      let y0 = halfH - (d0x * cux + d0y * cuy + d0z * cuz) * s0;
      let x1 = halfW + (d1x * rx + d1y * ry + d1z * rz) * s1;
      let y1 = halfH - (d1x * cux + d1y * cuy + d1z * cuz) * s1;
      let x2 = halfW + (d2x * rx + d2y * ry + d2z * rz) * s2;
      let y2 = halfH - (d2x * cux + d2y * cuy + d2z * cuz) * s2;

      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
      if (minX > maxX) continue;
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      if (minY > maxY) continue;

      // Two-sided hemisphere + key + fill + subtle rim shading
      const nIdx = i * 3;
      let nx = norm[nIdx];
      let ny = norm[nIdx + 1];
      let nz = norm[nIdx + 2];
      const camDot = nx * fdx + ny * fdy + nz * fdz;
      if (camDot > 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const upDot = gltfMode ? ny : nz;
      const shade = Math.min(
        1.22,
        Math.max(
          0.24,
          0.44 +
            0.16 * upDot +
            Math.max(0, nx * lx + ny * ly + nz * lz) * 0.56 +
            Math.max(0, nx * fx + ny * fy + nz * fz) * 0.22 +
            Math.max(0, -camDot) * 0.1,
        ),
      );

      const baseR = cols[nIdx];
      const baseG = cols[nIdx + 1];
      const baseB = cols[nIdx + 2];
      const texIdx = texIndices ? texIndices[i] : -1;
      const sampler = texIdx >= 0 ? textures[texIdx] : null;

      // Micro-triangle fast path (huge win for dense 100k-420k tri meshes)
      if (!sampler && maxX - minX <= 1 && maxY - minY <= 1) {
        const px = Math.max(0, Math.min(W - 1, Math.round((x0 + x1 + x2) * 0.33333334)));
        const py = Math.max(0, Math.min(H - 1, Math.round((y0 + y1 + y2) * 0.33333334)));
        const idx = py * W + px;
        const zAvg = (z0 + z1 + z2) * 0.33333334;
        if (zAvg < zBuf[idx]) {
          zBuf[idx] = zAvg;
          colorBuf[idx] = packRgba(
            Math.min(255, Math.round(baseR * shade)),
            Math.min(255, Math.round(baseG * shade)),
            Math.min(255, Math.round(baseB * shade)),
          );
        }
        continue;
      }

      let area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
      if (Math.abs(area) < 1e-4) continue;

      let tz0 = z0;
      let tz1 = z1;
      let tz2 = z2;
      let u0 = 0;
      let v0 = 0;
      let u1 = 0;
      let v1 = 0;
      let u2 = 0;
      let v2 = 0;
      if (sampler && uvs) {
        const ui = i * 6;
        u0 = uvs[ui];
        v0 = uvs[ui + 1];
        u1 = uvs[ui + 2];
        v1 = uvs[ui + 3];
        u2 = uvs[ui + 4];
        v2 = uvs[ui + 5];
      }

      if (area < 0) {
        area = -area;
        let tmp = x1; x1 = x2; x2 = tmp;
        tmp = y1; y1 = y2; y2 = tmp;
        tmp = tz1; tz1 = tz2; tz2 = tmp;
        if (sampler) {
          tmp = u1; u1 = u2; u2 = tmp;
          tmp = v1; v1 = v2; v2 = tmp;
        }
      }

      const invArea = 1 / area;
      const a0 = y1 - y2;
      const b0 = x2 - x1;
      const a1 = y2 - y0;
      const b1 = x0 - x2;
      const a2 = y0 - y1;
      const b2 = x1 - x0;

      const startX = minX + 0.5;
      const startY = minY + 0.5;
      let rowW0 = (x2 - x1) * (startY - y1) - (y2 - y1) * (startX - x1);
      let rowW1 = (x0 - x2) * (startY - y2) - (y0 - y2) * (startX - x2);
      let rowW2 = (x1 - x0) * (startY - y0) - (y1 - y0) * (startX - x0);

      if (!sampler) {
        const packed = packRgba(
          Math.min(255, Math.round(baseR * shade)),
          Math.min(255, Math.round(baseG * shade)),
          Math.min(255, Math.round(baseB * shade)),
        );
        for (let py = minY; py <= maxY; py++) {
          let w0 = rowW0;
          let w1 = rowW1;
          let w2 = rowW2;
          let idx = py * W + minX;
          for (let px = minX; px <= maxX; px++) {
            if (w0 >= 0 && w1 >= 0 && w2 >= 0) {
              const z = (w0 * tz0 + w1 * tz1 + w2 * tz2) * invArea;
              if (z < zBuf[idx]) {
                zBuf[idx] = z;
                colorBuf[idx] = packed;
              }
            }
            w0 += a0;
            w1 += a1;
            w2 += a2;
            idx++;
          }
          rowW0 += b0;
          rowW1 += b1;
          rowW2 += b2;
        }
      } else {
        // Perspective-correct per-pixel texture sampling
        const iz0 = 1 / tz0;
        const iz1 = 1 / tz1;
        const iz2 = 1 / tz2;
        const u0z = u0 * iz0;
        const v0z = v0 * iz0;
        const u1z = u1 * iz1;
        const v1z = v1 * iz1;
        const u2z = u2 * iz2;
        const v2z = v2 * iz2;
        const tw = sampler.width;
        const th = sampler.height;
        const tData = sampler.data;
        const flipY = sampler.flipY;
        const rScale = (baseR * shade) / 255;
        const gScale = (baseG * shade) / 255;
        const bScale = (baseB * shade) / 255;

        for (let py = minY; py <= maxY; py++) {
          let w0 = rowW0;
          let w1 = rowW1;
          let w2 = rowW2;
          let idx = py * W + minX;
          for (let px = minX; px <= maxX; px++) {
            if (w0 >= 0 && w1 >= 0 && w2 >= 0) {
              const l0 = w0 * invArea;
              const l1 = w1 * invArea;
              const l2 = w2 * invArea;
              const invZ = l0 * iz0 + l1 * iz1 + l2 * iz2;
              const z = 1 / invZ;
              if (z < zBuf[idx]) {
                zBuf[idx] = z;
                const u = (l0 * u0z + l1 * u1z + l2 * u2z) * z;
                const v = (l0 * v0z + l1 * v1z + l2 * v2z) * z;
                const wu = u - Math.floor(u);
                const wv = v - Math.floor(v);
                const tx = Math.min(tw - 1, Math.max(0, Math.floor(wu * tw)));
                const ty = Math.min(th - 1, Math.max(0, Math.floor((flipY ? 1 - wv : wv) * th)));
                const ti = (ty * tw + tx) * 4;
                colorBuf[idx] = packRgba(
                  Math.min(255, Math.round(tData[ti] * rScale)),
                  Math.min(255, Math.round(tData[ti + 1] * gScale)),
                  Math.min(255, Math.round(tData[ti + 2] * bScale)),
                );
              }
            }
            w0 += a0;
            w1 += a1;
            w2 += a2;
            idx++;
          }
          rowW0 += b0;
          rowW1 += b1;
          rowW2 += b2;
        }
      }
    }

    // 3. Blit to visible canvas
    if (useLowRes && imageData) {
      if (!lowResCanvas) {
        lowResCanvas = document.createElement('canvas');
        lowResCtx = lowResCanvas.getContext('2d');
      }
      if (lowResCanvas && lowResCtx) {
        if (lowResCanvas.width !== W || lowResCanvas.height !== H) {
          lowResCanvas.width = W;
          lowResCanvas.height = H;
        }
        lowResCtx.putImageData(imageData, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(lowResCanvas, 0, 0, canvas.width, canvas.height);
      }
    } else if (imageData) {
      ctx.putImageData(imageData, 0, 0);
    }
  }

  function scheduleRender(interactive: boolean) {
    if (rafId || disposed) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      renderNow(interactive);
    });
  }

  function resize() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    cssW = w;
    cssH = h;
    // Cap software backing store pixel ratio at 1.25 for crispness + fast full-mesh rasterization
    const scale = Math.min(window.devicePixelRatio || 1, 1.25);
    canvas.width = Math.max(1, Math.round(cssW * scale));
    canvas.height = Math.max(1, Math.round(cssH * scale));
    renderNow(false);
  }

  // Pointer orbit controls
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
    scheduleRender(true);
  };

  const endDrag = (e: PointerEvent) => {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    const wasDragging = dragging;
    dragging = false;
    activePointerId = null;
    canvas.style.cursor = 'grab';
    if (wasDragging) {
      // Re-render at full crisp resolution once drag completes
      renderNow(false);
    }
  };

  const onPointerLeave = () => {
    if (!dragging) enableZoom = false;
  };

  const onWheel = (e: WheelEvent) => {
    if (!enableZoom) return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.1 : 1 / 1.1;
    distance = Math.max(radius * 1.4, Math.min(radius * 12, distance * factor));
    scheduleRender(false);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  return {
    reset() {
      theta = initTheta;
      phi = initPhi;
      distance = initDistance;
      renderNow(false);
    },
    setWireframe(on: boolean) {
      wireframe = on;
      renderNow(false);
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
