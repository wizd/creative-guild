// npm run assets — rebuilds public/models/*.stl and public/thumbs/*.jpg from tools/parts.mjs.
// Needs Chromium: set CHROMIUM_PATH to its executable.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';
import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { PARTS } from './parts.mjs';

const root = path.resolve(import.meta.dirname, '..');

for (const [name, build] of Object.entries(PARTS)) {
  const group = new THREE.Group();
  for (const part of build()) if (part.stl) group.add(new THREE.Mesh(part.geometry));
  if (!group.children.length) continue;
  const stl = new STLExporter().parse(group, { binary: true });
  fs.writeFileSync(path.join(root, 'public/models', `${name}.stl`), Buffer.from(stl.buffer));
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = http.createServer((req, res) => {
  const file = path.join(root, path.normalize(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(root) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
page.on('pageerror', (error) => console.error(error));
await page.goto(`http://127.0.0.1:${server.address().port}/tools/thumb.html`);
await page.waitForFunction(() => window.ready);
for (const name of Object.keys(PARTS)) {
  await page.evaluate((n) => window.draw(n), name);
  await page.screenshot({ path: path.join(root, 'public/thumbs', `${name}.jpg`), type: 'jpeg', quality: 82 });
}
await browser.close();
server.close();
