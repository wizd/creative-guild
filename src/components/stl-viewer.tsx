'use client';

import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import {
  detectModelExt,
  fetchModelBuffer,
  isGltfExt,
  pickInitialModelIndex,
  stripGlbTextures,
  summarizeLoadError,
} from '@/lib/model-viewer.ts';
import {
  createSoftware2DStage,
  extractTrianglesFromGeometry,
  extractTrianglesFromGltfScene,
  type SoftwareStageHandle,
} from '@/lib/software-3d-renderer.ts';

type Model = { label: string; url: string };
type Labels = {
  loading: string;
  error: string;
  hint: string;
  canvas: string;
  size: string;
  triangles: string;
  wireframe: string;
  reset: string;
  download: string;
  retry?: string;
};
type Info = { size: [number, number, number]; triangles: number; unit: 'mm' | 'u' };
type Stage = SoftwareStageHandle;

const MAX_OUTLINED_TRIANGLES = 200_000;

type ThreeModule = typeof import('three');

/**
 * Probes WebGL2 with layered fallback options before constructing THREE.WebGLRenderer.
 * Returns null cleanly (without noisy WebGL console errors) when WebGL2 is unavailable.
 */
function tryCreateWebGLRenderer(THREE: ThreeModule): THREE.WebGLRenderer | null {
  if (typeof WebGL2RenderingContext === 'undefined') return null;

  const attempts: Array<{
    antialias: boolean;
    alpha: boolean;
    powerPreference: WebGLPowerPreference;
    failIfMajorPerformanceCaveat?: boolean;
  }> = [
    { antialias: true, alpha: true, powerPreference: 'high-performance' },
    { antialias: false, alpha: true, powerPreference: 'default', failIfMajorPerformanceCaveat: false },
  ];

  for (const opts of attempts) {
    const canvas = document.createElement('canvas');
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', opts as WebGLContextAttributes) as WebGL2RenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) continue;

    try {
      return new THREE.WebGLRenderer({
        canvas,
        context: gl,
        antialias: opts.antialias,
        alpha: opts.alpha,
        powerPreference: opts.powerPreference,
      });
    } catch {
      // Try next tier or software fallback
    }
  }
  return null;
}

/** Builds the 3D scene (WebGL2 with automatic seamless fallback to Canvas 2D software 3D renderer). */
async function createStage(
  host: HTMLElement,
  url: string,
  color: string,
  label: string,
  signal: AbortSignal,
  isStale: () => boolean,
): Promise<{ stage: Stage; info: Info } | null> {
  const ext = detectModelExt(url);
  const gltfMode = isGltfExt(ext);
  const buffer = await fetchModelBuffer(url, { retries: 2, retryDelayMs: 250, signal });
  if (isStale()) return null;

  const THREE = await import('three');
  if (isStale()) return null;

  const scene = new THREE.Scene();
  const disposables: (() => void)[] = [];
  const wireframeTargets: { wireframe: boolean }[] = [];
  let outline: { visible: boolean } | null = null;
  let info: Info;
  let radius: number;
  let gltfRoot: THREE.Object3D | null = null;
  let stlGeometry: THREE.BufferGeometry | null = null;

  const disposeSceneResources = () => {
    while (disposables.length > 0) {
      const fn = disposables.pop();
      fn?.();
    }
  };

  try {
    if (gltfMode) {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      if (isStale()) return null;
      const loader = new GLTFLoader();
      const resourcePath = url.slice(0, url.lastIndexOf('/') + 1);

      let gltf;
      try {
        gltf = await loader.parseAsync(buffer, resourcePath);
      } catch (parseErr) {
        // If an embedded texture fails to decode in this browser, retry with textures stripped.
        const stripped = stripGlbTextures(buffer);
        if (!stripped) throw parseErr;
        gltf = await loader.parseAsync(stripped, resourcePath);
      }
      if (isStale()) return null;

      const root = gltf.scene;
      gltfRoot = root;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      radius = size.length() / 2;
      if (!(radius > 0)) throw new Error('empty model');

      const center = box.getCenter(new THREE.Vector3());
      root.position.sub(center);
      root.updateMatrixWorld(true);

      let triangles = 0;
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const geom = obj.geometry;
        if (!geom) return;
        const pos = geom.getAttribute('position');
        if (pos) {
          if (!geom.getAttribute('normal')) {
            geom.computeVertexNormals();
          }
          triangles += geom.index ? Math.round(geom.index.count / 3) : Math.round(pos.count / 3);
        }
        if (!obj.material) {
          obj.material = new THREE.MeshStandardMaterial({
            color,
            roughness: 0.7,
            side: THREE.DoubleSide,
          });
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat && 'wireframe' in mat) wireframeTargets.push(mat as { wireframe: boolean });
        }
      });

      scene.add(root);
      info = { size: [size.x, size.y, size.z], triangles, unit: size.length() > 10 ? 'mm' : 'u' };

      const cell = 10 ** Math.floor(Math.log10(radius));
      const span = cell * Math.ceil((radius * 5) / cell / 2) * 2;
      const grid = new THREE.GridHelper(span, Math.max(2, Math.round(span / cell)), '#9fd3bf', '#3c8270');
      grid.position.y = -size.y / 2;
      scene.add(grid);

      scene.add(new THREE.HemisphereLight('#ffffff', '#8fb0a3', 2.2));
      const sun = new THREE.DirectionalLight('#fff6e8', 2.2);
      sun.position.set(1.2, 2.0, 1.5);
      scene.add(sun);
      const fill = new THREE.DirectionalLight('#d8efe6', 0.9);
      fill.position.set(-1.5, 0.8, -1.2);
      scene.add(fill);

      disposables.push(() => {
        root.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat) continue;
            for (const val of Object.values(mat)) {
              if (val instanceof THREE.Texture) val.dispose();
            }
            mat.dispose();
          }
        });
        grid.dispose();
      });
    } else {
      const { STLLoader } = await import('three/addons/loaders/STLLoader.js');
      if (isStale()) return null;
      const geometry = new STLLoader().parse(buffer);
      if (isStale()) {
        geometry.dispose();
        return null;
      }
      stlGeometry = geometry;

      const posAttr = geometry.getAttribute('position');
      if (!posAttr || posAttr.count === 0) {
        geometry.dispose();
        throw new Error('empty model');
      }
      if (!geometry.getAttribute('normal')) {
        geometry.computeVertexNormals();
      }
      geometry.computeBoundingBox();
      const size = geometry.boundingBox!.getSize(new THREE.Vector3());
      radius = size.length() / 2;
      if (!(radius > 0)) {
        geometry.dispose();
        throw new Error('empty model');
      }
      info = {
        size: [size.x, size.y, size.z],
        triangles: Math.round(posAttr.count / 3),
        unit: 'mm',
      };
      geometry.center();

      const material = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.7,
        side: THREE.DoubleSide,
        flatShading: true,
      });
      wireframeTargets.push(material);
      scene.add(new THREE.Mesh(geometry, material));

      // Outlines keep same-facing surfaces apart. Skipped on dense scans, where they are slow and add nothing.
      const outlineLines = new THREE.LineSegments(
        info.triangles <= MAX_OUTLINED_TRIANGLES ? new THREE.EdgesGeometry(geometry, 30) : new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ color: '#0b1d18', transparent: true, opacity: 0.55 }),
      );
      outline = outlineLines;
      scene.add(outlineLines);

      const cell = 10 ** Math.floor(Math.log10(radius));
      const span = cell * Math.ceil((radius * 5) / cell / 2) * 2;
      const grid = new THREE.GridHelper(span, Math.max(2, Math.round(span / cell)), '#9fd3bf', '#3c8270');
      grid.rotateX(Math.PI / 2);
      grid.position.z = -size.z / 2;
      scene.add(grid);

      scene.add(new THREE.HemisphereLight('#ffffff', '#7d9c90', 2));
      const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
      sun.position.set(-1, -1.2, 2);
      scene.add(sun);

      disposables.push(() => {
        geometry.dispose();
        material.dispose();
        outlineLines.geometry.dispose();
        outlineLines.material.dispose();
        grid.dispose();
      });
    }

    const buildSoftwareFallback = (): Stage => {
      const meshData =
        gltfMode && gltfRoot
          ? extractTrianglesFromGltfScene(gltfRoot, color)
          : extractTrianglesFromGeometry(stlGeometry!, color);
      disposeSceneResources();
      return createSoftware2DStage(host, meshData, { size: info.size, radius }, { gltfMode, label });
    };

    const renderer = tryCreateWebGLRenderer(THREE);
    if (!renderer) {
      return { stage: buildSoftwareFallback(), info };
    }

    const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
    if (isStale()) {
      renderer.dispose();
      disposeSceneResources();
      return null;
    }

    const camera = new THREE.PerspectiveCamera(32, 1, radius / 50, radius * 60);
    if (gltfMode) {
      camera.up.set(0, 1, 0);
      camera.position.set(0.68, 0.55, 1.0).normalize().multiplyScalar(radius * 4.2);
    } else {
      camera.up.set(0, 0, 1);
      camera.position.set(0.62, -1, 0.7).normalize().multiplyScalar(radius * 4.2);
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (gltfMode) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }
    const canvas = renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    canvas.dataset.renderer = 'webgl2';
    host.append(canvas);

    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.minDistance = radius * 1.4;
    controls.maxDistance = radius * 12;
    // Vertical swipes and the wheel keep scrolling the page until the visitor clicks into the model.
    canvas.style.touchAction = 'pan-y';
    controls.enableZoom = false;
    const allowZoom = () => (controls.enableZoom = true);
    const blockZoom = () => (controls.enableZoom = false);
    canvas.addEventListener('pointerdown', allowZoom);
    canvas.addEventListener('pointerleave', blockZoom);
    controls.saveState();

    let webglDisposed = false;
    let fallbackStage: Stage | null = null;
    let wireframeOn = false;

    const render = () => {
      if (webglDisposed) return;
      renderer.render(scene, camera);
    };
    controls.addEventListener('change', render);

    const resize = () => {
      if (webglDisposed) return;
      const { clientWidth, clientHeight } = host;
      if (!clientWidth || !clientHeight) return;
      renderer.setSize(clientWidth, clientHeight);
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      render();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(host);
    // Render first frame synchronously if container already has non-zero layout dimensions.
    resize();

    const disposeWebGL = (releaseContext = true) => {
      if (webglDisposed) return;
      webglDisposed = true;
      observer.disconnect();
      canvas.removeEventListener('pointerdown', allowZoom);
      canvas.removeEventListener('pointerleave', blockZoom);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      renderer.dispose();
      if (releaseContext) {
        try {
          renderer.forceContextLoss();
        } catch {
          // Ignore if context was already lost
        }
      }
      canvas.remove();
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      if (webglDisposed || isStale()) return;
      disposeWebGL(false);
      try {
        fallbackStage = buildSoftwareFallback();
        if (wireframeOn) fallbackStage.setWireframe(true);
      } catch {
        disposeSceneResources();
      }
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    const stage: Stage = {
      reset() {
        if (fallbackStage) return fallbackStage.reset();
        controls.reset();
      },
      setWireframe(on) {
        wireframeOn = on;
        if (fallbackStage) return fallbackStage.setWireframe(on);
        for (const target of wireframeTargets) target.wireframe = on;
        if (outline) outline.visible = !on;
        render();
      },
      dispose() {
        if (fallbackStage) {
          fallbackStage.dispose();
          fallbackStage = null;
        }
        disposeWebGL();
        disposeSceneResources();
      },
    };
    return { stage, info };
  } catch (error) {
    disposeSceneResources();
    throw error;
  }
}

export function StlViewer({ models, color, lang, labels }: { models: Model[]; color: string; lang: string; labels: Labels }) {
  const modelsKey = models.map((m) => m.url).join('|');
  const [active, setActive] = useState(() => pickInitialModelIndex(models));
  const [attempt, setAttempt] = useState(0);
  const [info, setInfo] = useState<Info | null>(null);
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const prevModelsKey = useRef(modelsKey);

  useEffect(() => {
    if (prevModelsKey.current !== modelsKey) {
      prevModelsKey.current = modelsKey;
      setActive(pickInitialModelIndex(models));
    }
  }, [modelsKey, models]);

  const safeActive = active >= 0 && active < models.length ? active : pickInitialModelIndex(models);
  const current = models[safeActive];
  const url = current?.url ?? '';
  const ext = detectModelExt(url);
  const downloadLabel =
    ext === 'stl' ? labels.download : lang === 'zh' ? `下载 ${ext.toUpperCase()}` : `Download ${ext.toUpperCase()}`;
  const retryLabel = labels.retry ?? (lang === 'zh' ? '重试' : 'Retry');

  useEffect(() => {
    if (!url || !host.current) return;
    let stale = false;
    const controller = new AbortController();
    setInfo(null);
    setErrorReason(null);
    setWireframe(false);

    createStage(host.current, url, color, labels.canvas, controller.signal, () => stale)
      .then((result) => {
        if (!result) return;
        if (stale) return result.stage.dispose();
        stage.current = result.stage;
        setInfo(result.info);
      })
      .catch((error) => {
        if (stale || controller.signal.aborted) return;
        console.warn('3D preview failed', error);
        setErrorReason(summarizeLoadError(error, lang));
      });

    return () => {
      stale = true;
      controller.abort();
      stage.current?.dispose();
      stage.current = null;
    };
  }, [url, color, labels.canvas, lang, attempt]);

  const dim = (value: number) => value.toLocaleString(lang, { maximumFractionDigits: info?.unit === 'u' ? 3 : 1 });
  const tool = 'inline-flex min-h-11 items-center rounded-md px-3 hover:bg-line/50 aria-pressed:bg-mat aria-pressed:text-on-mat disabled:opacity-50';

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-sheet">
      {models.length > 1 && (
        <div className="flex gap-1 border-b border-line p-1">
          {models.map((model, i) => (
            <button
              key={`${i}-${model.url}`}
              type="button"
              aria-pressed={i === safeActive}
              onClick={() => setActive(i)}
              className={tool}
            >
              {model.label}
            </button>
          ))}
        </div>
      )}
      <div ref={host} className="relative aspect-4/3 w-full bg-[#0f5b4a] *:[canvas]:absolute *:[canvas]:inset-0">
        {!info && (
          <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
            <p>{errorReason ? labels.error : labels.loading}</p>
            {errorReason && (
              <>
                <p className="text-sm text-white/80">{errorReason}</p>
                <button
                  type="button"
                  onClick={() => setAttempt((n) => n + 1)}
                  className="inline-flex min-h-10 items-center rounded-md border border-white/40 bg-white/10 px-4 text-sm font-medium text-white hover:bg-white/20"
                >
                  {retryLabel}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-t border-line px-2 py-1">
        <div className="flex flex-wrap">
          <button type="button" disabled={!info} onClick={() => stage.current?.reset()} className={tool}>
            {labels.reset}
          </button>
          <button
            type="button"
            disabled={!info}
            aria-pressed={wireframe}
            onClick={() => {
              stage.current?.setWireframe(!wireframe);
              setWireframe(!wireframe);
            }}
            className={tool}
          >
            {labels.wireframe}
          </button>
          <a href={url} download className={tool}>
            {downloadLabel}
          </a>
        </div>
        {info && (
          <p className="px-2 py-1 text-sm text-soft tabular-nums">
            {labels.size} {info.size.map(dim).join(' × ')} {info.unit === 'mm' ? 'mm' : 'm'} · {labels.triangles}{' '}
            {info.triangles.toLocaleString(lang)}
          </p>
        )}
      </div>
      <p className="px-4 pb-3 text-sm text-soft">{labels.hint}</p>
    </div>
  );
}
