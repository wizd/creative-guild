// Parametric sample parts, in millimetres, Z up. Each part is { geometry, color, stl? };
// parts marked stl: true are merged into the project's STL file, the rest only appear in the thumbnail.
import * as THREE from 'three';

const move = (geometry, x = 0, y = 0, z = 0) => geometry.translate(x, y, z);
const box = (w, d, h, x = 0, y = 0, z = 0) => move(new THREE.BoxGeometry(w, d, h), x, y, z + h / 2);
const rod = (r, h, x = 0, y = 0, z = 0, r2 = r) =>
  move(new THREE.CylinderGeometry(r2, r, h, 48).rotateX(Math.PI / 2), x, y, z + h / 2);
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) =>
  move(new THREE.SphereGeometry(r, 40, 28).rotateX(Math.PI / 2).scale(sx, sy, sz), x, y, z);
const extrude = (shape, h, z = 0) =>
  move(new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 24 }), 0, 0, z);

function roundRect(w, d, r, target = new THREE.Shape(), cx = 0, cy = 0) {
  const x = cx - w / 2;
  const y = cy - d / 2;
  target.moveTo(x + r, y);
  target.lineTo(x + w - r, y).absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  target.lineTo(x + w, y + d - r).absarc(x + w - r, y + d - r, r, 0, Math.PI / 2);
  target.lineTo(x + r, y + d).absarc(x + r, y + d - r, r, Math.PI / 2, Math.PI);
  target.lineTo(x, y + r).absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return target;
}

function phoneStand() {
  const profile = new THREE.Shape(
    [[0, 0], [90, 0], [90, 20], [83, 20], [83, 8], [62, 8], [24, 96], [17, 93], [53, 8], [0, 8]].map(
      ([x, y]) => new THREE.Vector2(x, y),
    ),
  );
  const geometry = extrude(profile, 70).rotateX(Math.PI / 2);
  return [{ geometry: move(geometry, -45, 35, 0), color: '#f26b3a', stl: true }];
}

function roundBear() {
  const fur = '#e58fa8';
  const cream = '#f7e3dc';
  const dark = '#2b2320';
  const body = [
    ball(34, 0, 0, 34, 1, 0.92, 1),
    ball(27, 0, -2, 82, 1.08, 0.95, 0.95),
    ball(9, -21, 0, 104), ball(9, 21, 0, 104),
    ball(11, -33, -8, 46, 0.8, 0.9, 1.5), ball(11, 33, -8, 46, 0.8, 0.9, 1.5),
    ball(14, -18, -28, 13, 1, 1.3, 0.9), ball(14, 18, -28, 13, 1, 1.3, 0.9),
  ].map((geometry) => ({ geometry, color: fur, stl: true }));
  return [
    ...body,
    { geometry: ball(11, 0, -24, 76, 1.15, 0.7, 0.85), color: cream, stl: true },
    { geometry: ball(23, 0, -14, 34, 0.95, 0.85, 1), color: cream },
    { geometry: ball(3.4, 0, -32, 80, 1.3, 0.8, 0.9), color: dark },
    { geometry: ball(2.8, -11, -25.5, 87), color: dark },
    { geometry: ball(2.8, 11, -25.5, 87), color: dark },
  ];
}

function crystalLamp() {
  const source = new THREE.IcosahedronGeometry(60, 1).rotateX(0.55);
  const p = source.getAttribute('position');
  const kept = [];
  for (let i = 0; i < p.count; i += 3) {
    const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    if (z > -46) for (let k = i; k < i + 3; k++) kept.push(p.getX(k), p.getY(k), p.getZ(k) * 1.15 + 58);
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
  shell.computeVertexNormals();
  return [{ geometry: shell, color: '#f2e2bd', stl: true, edges: 1 }];
}

function enclosure({ height, vents, color }) {
  const face = roundRect(88, 58, 7);
  face.holes.push(roundRect(40, 22, 1.5, new THREE.Path(), -14, 6));
  for (let i = 0; i < vents; i++) face.holes.push(roundRect(3, 34, 1.4, new THREE.Path(), 17 + i * 6.2, 0));
  const wall = roundRect(88, 58, 7);
  wall.holes.push(roundRect(83.2, 53.2, 4.8, new THREE.Path()));
  return [
    { geometry: extrude(wall, height), color, stl: true },
    { geometry: extrude(face, 2.4, height), color, stl: true },
    { geometry: box(44, 26, 1.6, -14, 6, height - 2), color: '#0c1512' },
    { geometry: box(30, 2, 0.4, -16, 11, height - 0.4), color: '#7fe3c4' },
    { geometry: box(20, 2, 0.4, -21, 6, height - 0.4), color: '#7fe3c4' },
    { geometry: box(25, 2, 0.4, -18.5, 1, height - 0.4), color: '#f2b01e' },
    { geometry: box(78, 48, 1.6, 0, 0, 4), color: '#1d6b45' },
  ];
}

function gear(teeth, module, thickness, bore) {
  const root = (module * teeth) / 2 - 1.2 * module;
  const tip = (module * teeth) / 2 + 0.95 * module;
  const step = (Math.PI * 2) / teeth;
  const shape = new THREE.Shape();
  const at = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const points = [at(root, a - step * 0.33), at(tip, a - step * 0.12), at(tip, a + step * 0.12), at(root, a + step * 0.33)];
    points.forEach(([x, y], k) => (i === 0 && k === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  }
  shape.closePath();
  shape.holes.push(new THREE.Path().absarc(0, 0, bore, 0, Math.PI * 2, true));
  if (teeth > 20) {
    for (let i = 0; i < 5; i++) {
      const [x, y] = at(root * 0.62, (i / 5) * Math.PI * 2);
      shape.holes.push(new THREE.Path().absarc(x, y, root * 0.2, 0, Math.PI * 2, true));
    }
  }
  return extrude(shape, thickness);
}

function gearDemo() {
  const steel = '#aebcc4';
  const pinion = gear(12, 3, 9, 4.2).rotateZ(Math.PI / 12);
  return [
    { geometry: extrude(roundRect(142, 88, 8), 6), color: '#5b6f78', stl: true },
    { geometry: move(gear(24, 3, 9, 4.2), -22, 0, 8), color: steel, stl: true },
    { geometry: move(pinion, 32, 0, 8), color: '#f2b01e', stl: true },
    { geometry: rod(4, 16, -22, 0, 6), color: '#5b6f78', stl: true },
    { geometry: rod(4, 16, 32, 0, 6), color: '#5b6f78', stl: true },
    { geometry: rod(6.2, 30, -15.8, 19.1, 8, 5), color: '#f26b3a', stl: true },
  ];
}

function plantWaterer() {
  const potProfile = [[0, 0], [30, 0], [40, 58], [45, 58], [45, 68], [38, 68], [36, 60], [0, 60]].map(
    ([x, y]) => new THREE.Vector2(x, y),
  );
  const pot = move(new THREE.LatheGeometry(potProfile, 56).rotateX(Math.PI / 2), 28, 0, 0);
  const path = new THREE.CatmullRomCurve3(
    [[-52, 14, 50], [-50, 12, 88], [-30, 0, 104], [0, 0, 100], [12, 0, 78]].map((p) => new THREE.Vector3(...p)),
  );
  // Two open chambers: the larger one holds the tank, the smaller one the electronics.
  const walls = roundRect(48, 62, 6);
  walls.holes.push(roundRect(43, 34, 3.5, new THREE.Path(), 0, 11.5), roundRect(43, 20.5, 3.5, new THREE.Path(), 0, -18.25));
  const lid = roundRect(48, 62, 6);
  lid.holes.push(roundRect(14, 10, 2, new THREE.Path(), 0, 14));
  const leaves = Array.from({ length: 9 }, (_, i) => {
    const leaf = ball(20, 0, 0, 20, 0.34, 0.1, 1).rotateX(0.35 + (i % 3) * 0.24);
    return { geometry: move(leaf.rotateZ((i / 9) * Math.PI * 2), 28, 0, 58), color: i % 2 ? '#4fa36b' : '#6bbd7f' };
  });
  return [
    { geometry: pot, color: '#c9714d' },
    ...leaves,
    { geometry: extrude(roundRect(48, 62, 6), 2.4).translate(-52, 0, 0), color: '#e9efec', stl: true },
    { geometry: extrude(walls, 53.2, 2.4).translate(-52, 0, 0), color: '#e9efec', stl: true },
    { geometry: extrude(lid, 2.4, 55.6).translate(-52, 0, 0), color: '#e9efec' },
    { geometry: box(30, 1, 18, -52, -31.2, 26), color: '#0c1512' },
    { geometry: box(18, 0.6, 2.4, -55, -32, 36), color: '#7fe3c4' },
    { geometry: new THREE.TubeGeometry(path, 60, 2.6, 14), color: '#f2b01e' },
  ];
}

function sensorDashboard() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const z = i * 26;
    parts.push({ geometry: extrude(roundRect(120, 78, 6), 20, z), color: i === 2 ? '#8c7be0' : '#4a4470' });
    for (let k = 0; k < 6; k++) parts.push({ geometry: box(4, 1.2, 8, -48 + k * 8, -39.2, z + 6), color: '#211d38' });
    parts.push({ geometry: box(4, 1.2, 4, 48, -39.2, z + 8), color: '#7fe3c4' });
    parts.push({ geometry: box(4, 1.2, 4, 40, -39.2, z + 8), color: i === 1 ? '#f2b01e' : '#7fe3c4' });
  }
  [14, 24, 18, 34, 28, 44].forEach((h, i) =>
    parts.push({ geometry: box(11, 11, h, -40 + i * 16, 8, 72), color: i === 5 ? '#f2b01e' : '#cfc7f5' }),
  );
  return parts;
}

export const PARTS = {
  'phone-stand': phoneStand,
  'round-bear': roundBear,
  'crystal-lamp': crystalLamp,
  'climate-monitor': () => enclosure({ height: 26, vents: 4, color: '#3e8ede' }),
  'co2-monitor': () => enclosure({ height: 36, vents: 5, color: '#e9efec' }),
  'gear-demo': gearDemo,
  'plant-waterer': plantWaterer,
  'sensor-dashboard': sensorDashboard,
};
