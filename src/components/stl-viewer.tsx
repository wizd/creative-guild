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
type Info = { size: [number, number, number]; triangles: number };
type Stage = { reset: () => void; setWireframe: (on: boolean) => void; dispose: () => void };

const MAX_OUTLINED_TRIANGLES = 200_000;

/** Builds the scene. three.js is loaded only when a page actually shows a model. */
async function createStage(host: HTMLElement, url: string, color: string, label: string, isStale: () => boolean) {
  const [THREE, { OrbitControls }, { STLLoader }] = await Promise.all([
    import('three'),
    import('three/addons/controls/OrbitControls.js'),
    import('three/addons/loaders/STLLoader.js'),
  ]);
  const geometry = await new STLLoader().loadAsync(url);
  if (isStale()) {
    geometry.dispose();
    return null;
  }

  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const radius = size.length() / 2;
  if (!(radius > 0)) throw new Error('empty model');
  const info: Info = {
    size: [size.x, size.y, size.z],
    triangles: Math.round(geometry.getAttribute('position').count / 3),
  };
  geometry.center();

  const scene = new THREE.Scene();
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide, flatShading: true });
  scene.add(new THREE.Mesh(geometry, material));

  // Outlines keep same-facing surfaces apart. Skipped on dense scans, where they are slow and add nothing.
  const outline = new THREE.LineSegments(
    info.triangles <= MAX_OUTLINED_TRIANGLES ? new THREE.EdgesGeometry(geometry, 30) : new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: '#0b1d18', transparent: true, opacity: 0.55 }),
  );
  scene.add(outline);

  const cell = 10 ** Math.floor(Math.log10(radius));
  const span = cell * Math.ceil((radius * 5) / cell / 2) * 2;
  const grid = new THREE.GridHelper(span, span / cell, '#9fd3bf', '#3c8270');
  grid.rotateX(Math.PI / 2);
  grid.position.z = -size.z / 2;
  scene.add(grid);

  scene.add(new THREE.HemisphereLight('#ffffff', '#7d9c90', 2));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
  sun.position.set(-1, -1.2, 2);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(32, 1, radius / 50, radius * 60);
  camera.up.set(0, 0, 1);
  camera.position.set(0.62, -1, 0.7).normalize().multiplyScalar(radius * 4.2);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
      material.wireframe = on;
      outline.visible = !on;
      render();
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      geometry.dispose();
      material.dispose();
      outline.geometry.dispose();
      outline.material.dispose();
      grid.dispose();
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
        console.warn('STL preview failed', error);
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
      stage.current?.dispose();
      stage.current = null;
    };
  }, [url, color, labels.canvas]);

  const mm = (value: number) => value.toLocaleString(lang, { maximumFractionDigits: 1 });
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
            {labels.download}
          </a>
        </div>
        {info && (
          <p className="px-2 py-1 text-sm text-soft tabular-nums">
            {labels.size} {info.size.map(mm).join(' × ')} mm · {labels.triangles} {info.triangles.toLocaleString(lang)}
          </p>
        )}
      </div>
      <p className="px-4 pb-3 text-sm text-soft">{labels.hint}</p>
    </div>
  );
}
