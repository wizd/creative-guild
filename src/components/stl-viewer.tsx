'use client';

import { useEffect, useRef, useState } from 'react';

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
};
type Info = { size: [number, number, number]; triangles: number; unit: 'mm' | 'u' };
type Stage = { reset: () => void; setWireframe: (on: boolean) => void; dispose: () => void };

const MAX_OUTLINED_TRIANGLES = 200_000;

function detectExt(url: string): string {
  try {
    const pathname = new URL(url, 'http://localhost').pathname.toLowerCase();
    const dot = pathname.lastIndexOf('.');
    return dot >= 0 ? pathname.slice(dot + 1) : 'stl';
  } catch {
    const clean = url.split(/[?#]/)[0].toLowerCase();
    const dot = clean.lastIndexOf('.');
    return dot >= 0 ? clean.slice(dot + 1) : 'stl';
  }
}

function isGltfExt(ext: string) {
  return ext === 'glb' || ext === 'gltf';
}

/** Builds the scene. three.js and format loaders are loaded only when a page actually shows a model. */
async function createStage(host: HTMLElement, url: string, color: string, label: string, isStale: () => boolean) {
  const ext = detectExt(url);
  const gltfMode = isGltfExt(ext);
  const [THREE, { OrbitControls }] = await Promise.all([
    import('three'),
    import('three/addons/controls/OrbitControls.js'),
  ]);

  const scene = new THREE.Scene();
  const disposables: (() => void)[] = [];
  const wireframeTargets: { wireframe: boolean }[] = [];
  let outline: { visible: boolean } | null = null;
  let info: Info;
  let radius: number;

  if (gltfMode) {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(url);
    if (isStale()) return null;

    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    radius = size.length() / 2;
    if (!(radius > 0)) throw new Error('empty model');

    const center = box.getCenter(new THREE.Vector3());
    root.position.sub(center);

    let triangles = 0;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const geom = obj.geometry;
      if (geom) {
        triangles += geom.index
          ? Math.round(geom.index.count / 3)
          : Math.round((geom.getAttribute('position')?.count ?? 0) / 3);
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
    const geometry = await new STLLoader().loadAsync(url);
    if (isStale()) {
      geometry.dispose();
      return null;
    }

    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new THREE.Vector3());
    radius = size.length() / 2;
    if (!(radius > 0)) throw new Error('empty model');
    info = {
      size: [size.x, size.y, size.z],
      triangles: Math.round(geometry.getAttribute('position').count / 3),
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

  const camera = new THREE.PerspectiveCamera(32, 1, radius / 50, radius * 60);
  if (gltfMode) {
    camera.up.set(0, 1, 0);
    camera.position.set(0.68, 0.55, 1.0).normalize().multiplyScalar(radius * 4.2);
  } else {
    camera.up.set(0, 0, 1);
    camera.position.set(0.62, -1, 0.7).normalize().multiplyScalar(radius * 4.2);
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  if (gltfMode) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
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

  const render = () => renderer.render(scene, camera);
  controls.addEventListener('change', render);
  const observer = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = host;
    if (!clientWidth || !clientHeight) return;
    renderer.setSize(clientWidth, clientHeight);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    render();
  });
  observer.observe(host);

  const stage: Stage = {
    reset: () => controls.reset(),
    setWireframe(on) {
      for (const target of wireframeTargets) target.wireframe = on;
      if (outline) outline.visible = !on;
      render();
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      for (const fn of disposables) fn();
      renderer.dispose();
      canvas.remove();
    },
  };
  return { stage, info };
}

export function StlViewer({ models, color, lang, labels }: { models: Model[]; color: string; lang: string; labels: Labels }) {
  const [active, setActive] = useState(models.length - 1);
  const [info, setInfo] = useState<Info | null>(null);
  const [failed, setFailed] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const { url } = models[active];
  const ext = detectExt(url);
  const downloadLabel =
    ext === 'stl' ? labels.download : lang === 'zh' ? `下载 ${ext.toUpperCase()}` : `Download ${ext.toUpperCase()}`;

  useEffect(() => {
    let stale = false;
    setInfo(null);
    setFailed(false);
    setWireframe(false);
    createStage(host.current!, url, color, labels.canvas, () => stale)
      .then((result) => {
        if (!result) return;
        if (stale) return result.stage.dispose();
        stage.current = result.stage;
        setInfo(result.info);
      })
      .catch((error) => {
        console.warn('3D preview failed', error);
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
      stage.current?.dispose();
      stage.current = null;
    };
  }, [url, color, labels.canvas]);

  const dim = (value: number) => value.toLocaleString(lang, { maximumFractionDigits: info?.unit === 'u' ? 3 : 1 });
  const tool = 'inline-flex min-h-11 items-center rounded-md px-3 hover:bg-line/50 aria-pressed:bg-mat aria-pressed:text-on-mat disabled:opacity-50';

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-sheet">
      {models.length > 1 && (
        <div className="flex gap-1 border-b border-line p-1">
          {models.map((model, i) => (
            <button key={model.url} type="button" aria-pressed={i === active} onClick={() => setActive(i)} className={tool}>
              {model.label}
            </button>
          ))}
        </div>
      )}
      <div ref={host} className="relative aspect-4/3 w-full bg-[#0f5b4a] *:[canvas]:absolute *:[canvas]:inset-0">
        {!info && (
          <p role="status" className="absolute inset-0 grid place-items-center p-6 text-center text-white">
            {failed ? labels.error : labels.loading}
          </p>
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
