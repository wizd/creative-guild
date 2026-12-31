import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { GET as getAssetRoute, HEAD as headAssetRoute, OPTIONS as optionsAssetRoute } from '../src/app/assets/[kind]/[filename]/route.ts';
import { MAX_MULTIPART_BYTES, saveAsset } from '../src/lib/assets.ts';
import {
  computeSubsampleStride,
  detectModelExt,
  fetchModelBuffer,
  isGltfExt,
  linearToSrgbByte,
  parseHexRgb,
  pickInitialModelIndex,
  stripGlbTextures,
  summarizeLoadError,
} from '../src/lib/model-viewer.ts';

function buildGlbWithTexture(): ArrayBuffer {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0.5, 1, 0]);
  const binRaw = Buffer.from(positions.buffer);
  const binPad = (4 - (binRaw.length % 4)) % 4;
  const binChunk = Buffer.concat([binRaw, Buffer.alloc(binPad)]);

  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorFactor: [0.8, 0.4, 0.2, 1],
          baseColorTexture: { index: 0 },
        },
        normalTexture: { index: 0 },
      },
    ],
    textures: [{ source: 0, sampler: 0 }],
    images: [{ mimeType: 'image/png', uri: 'data:image/png;base64,INVALID' }],
    samplers: [{}],
    buffers: [{ byteLength: binRaw.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binRaw.length, target: 34962 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);
  const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length;

  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);

  const full = Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
  return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
}

test('detectModelExt and pickInitialModelIndex prefer GLB assemblies and keep latest STL default', () => {
  assert.equal(detectModelExt('/assets/models/abc-assembly.GLB?v=1'), 'glb');
  assert.equal(detectModelExt('/models/part.stl#top'), 'stl');
  assert.equal(isGltfExt('glb'), true);
  assert.equal(isGltfExt('gltf'), true);
  assert.equal(isGltfExt('stl'), false);

  assert.equal(
    pickInitialModelIndex([
      { url: '/assets/models/design-assembly.glb' },
      { url: '/assets/models/mfg-part.stl' },
    ]),
    0,
  );
  assert.equal(
    pickInitialModelIndex([
      { url: '/models/proto.stl' },
      { url: '/models/final.stl' },
    ]),
    1,
  );
  assert.equal(pickInitialModelIndex([{ url: '/models/only.stl' }]), 0);
  assert.equal(pickInitialModelIndex([]), 0);
});

test('fetchModelBuffer retries transient 5xx/network errors and fails fast on 404 or HTML responses', async () => {
  // Retry transient 503 then succeed
  let calls = 0;
  const buf = await fetchModelBuffer('https://example.test/m.stl', {
    retries: 2,
    retryDelayMs: 1,
    fetchImpl: async () => {
      calls++;
      if (calls < 3) return new Response('busy', { status: 503 });
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { 'content-type': 'model/stl' },
      });
    },
  });
  assert.equal(calls, 3);
  assert.equal(buf.byteLength, 4);

  // Fail fast on 404 (no retries)
  let notFoundCalls = 0;
  await assert.rejects(
    () =>
      fetchModelBuffer('https://example.test/missing.stl', {
        retries: 2,
        retryDelayMs: 1,
        fetchImpl: async () => {
          notFoundCalls++;
          return new Response('Not Found', { status: 404 });
        },
      }),
    /HTTP 404/,
  );
  assert.equal(notFoundCalls, 1);

  // Reject HTML error page even with 200 status
  await assert.rejects(
    () =>
      fetchModelBuffer('https://example.test/fake.glb', {
        retries: 2,
        retryDelayMs: 1,
        fetchImpl: async () =>
          new Response('<html><body>error</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          }),
      }),
    /Unexpected HTML/,
  );

  // Reject empty file
  await assert.rejects(
    () =>
      fetchModelBuffer('https://example.test/empty.glb', {
        retries: 1,
        retryDelayMs: 1,
        fetchImpl: async () => new Response(new Uint8Array(0), { status: 200 }),
      }),
    /Empty model/,
  );
});

test('stripGlbTextures removes embedded textures while preserving valid GLB geometry and base colors', () => {
  const original = buildGlbWithTexture();
  const stripped = stripGlbTextures(original);
  assert.ok(stripped);
  const view = new DataView(stripped);
  assert.equal(view.getUint32(0, true), 0x46546c67); // glTF
  assert.equal(view.getUint32(4, true), 2);
  assert.equal(view.getUint32(8, true), stripped.byteLength);

  const jsonLen = view.getUint32(12, true);
  assert.equal(jsonLen % 4, 0);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(stripped, 20, jsonLen)));
  assert.equal('images' in doc, false);
  assert.equal('textures' in doc, false);
  assert.equal('samplers' in doc, false);
  assert.deepEqual(doc.materials[0].pbrMetallicRoughness.baseColorFactor, [0.8, 0.4, 0.2, 1]);
  assert.equal('baseColorTexture' in doc.materials[0].pbrMetallicRoughness, false);
  assert.equal('normalTexture' in doc.materials[0], false);

  // Running stripGlbTextures again on a texture-free GLB returns null (no changes needed)
  assert.equal(stripGlbTextures(stripped), null);
});

test('color, stride, and error summary helpers produce expected results', () => {
  assert.deepEqual(parseHexRgb('#2b6cb0'), [43, 108, 176]);
  assert.deepEqual(parseHexRgb('#0f8'), [0, 255, 136]);
  assert.equal(linearToSrgbByte(0), 0);
  assert.equal(linearToSrgbByte(1), 255);
  assert.ok(linearToSrgbByte(0.5) > 180 && linearToSrgbByte(0.5) < 195);

  assert.equal(computeSubsampleStride(5000, 14000), 1);
  assert.equal(computeSubsampleStride(28000, 14000), 2);

  assert.match(summarizeLoadError(new Error('HTTP 502'), 'zh'), /HTTP 502/);
  assert.match(summarizeLoadError(new Error('HTTP 404'), 'en'), /HTTP 404/);
  assert.match(summarizeLoadError(new TypeError('Failed to fetch'), 'zh'), /网络/);
});

test('GET /assets/[kind]/[filename] streams bytes, supports ETag 304, HEAD, OPTIONS, and blocks traversal/symlinks', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-stream-route-'));
  const prevUploadDir = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = dir;

  try {
    // Save a valid binary STL (100 triangles = 84 + 5000 bytes)
    const stl = Buffer.alloc(84 + 100 * 50);
    stl.writeUInt32LE(100, 80);
    stl.write('Creative Guild Streaming Test', 0, 'ascii');
    const saved = saveAsset({
      kind: 'model',
      filename: 'gear.stl',
      data: stl,
      maxBytes: MAX_MULTIPART_BYTES,
      baseDir: dir,
    });
    assert.equal(saved.ok, true);
    if (!saved.ok) throw new Error('expected saved');

    const filename = saved.asset.filename;
    const params = Promise.resolve({ kind: 'models', filename });

    // GET 200 streaming
    const res = await getAssetRoute(new Request(`http://localhost/assets/models/${filename}`), { params });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'model/stl');
    assert.equal(res.headers.get('content-length'), String(stl.length));
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.match(res.headers.get('cache-control') ?? '', /immutable/);
    const etag = res.headers.get('etag');
    assert.ok(etag);
    const streamed = Buffer.from(await res.arrayBuffer());
    assert.deepEqual(streamed, stl);

    // GET 304 on matching ETag
    const res304 = await getAssetRoute(
      new Request(`http://localhost/assets/models/${filename}`, { headers: { 'if-none-match': etag } }),
      { params },
    );
    assert.equal(res304.status, 304);

    // HEAD 200
    const headRes = await headAssetRoute(new Request(`http://localhost/assets/models/${filename}`, { method: 'HEAD' }), {
      params,
    });
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get('content-length'), String(stl.length));
    assert.equal(headRes.headers.get('etag'), etag);

    // OPTIONS 204
    const optRes = optionsAssetRoute();
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get('access-control-allow-origin'), '*');

    // Traversal -> 400
    const badRes = await getAssetRoute(new Request('http://localhost/assets/models/..%2Fsecret.stl'), {
      params: Promise.resolve({ kind: 'models', filename: '../secret.stl' }),
    });
    assert.equal(badRes.status, 400);

    // Missing -> 404
    const missingRes = await getAssetRoute(new Request('http://localhost/assets/models/missing.stl'), {
      params: Promise.resolve({ kind: 'models', filename: 'missing.stl' }),
    });
    assert.equal(missingRes.status, 404);

    // Symlink -> 404
    const symlinkPath = path.join(dir, 'models', 'link.stl');
    fs.symlinkSync(path.join(dir, 'models', filename), symlinkPath);
    const symRes = await getAssetRoute(new Request('http://localhost/assets/models/link.stl'), {
      params: Promise.resolve({ kind: 'models', filename: 'link.stl' }),
    });
    assert.equal(symRes.status, 404);
  } finally {
    if (prevUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = prevUploadDir;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
