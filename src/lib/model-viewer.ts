export function detectModelExt(url: string): string {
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

export function isGltfExt(ext: string): boolean {
  return ext === 'glb' || ext === 'gltf';
}

/**
 * Picks the default model tab index:
 * - Prefers the first GLB/GLTF assembly model when available (colored multi-part preview).
 * - Otherwise picks the last model (latest manufacturing phase STL).
 */
export function pickInitialModelIndex(models: readonly { url: string }[]): number {
  if (models.length <= 1) return 0;
  const gltfIdx = models.findIndex((m) => isGltfExt(detectModelExt(m.url)));
  return gltfIdx >= 0 ? gltfIdx : models.length - 1;
}

export type FetchModelOptions = {
  retries?: number;
  retryDelayMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
};

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * Fetches a 3D model binary with exponential-backoff retries, HTTP status verification,
 * HTML error-page rejection, and empty-payload protection.
 */
export async function fetchModelBuffer(url: string, options: FetchModelOptions = {}): Promise<ArrayBuffer> {
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 250;
  const fetchFn = options.fetchImpl ?? fetch;
  const { signal } = options;

  let lastError: unknown = new Error('Network error');

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    try {
      const response = await fetchFn(url, { signal });
      if (!response.ok) {
        const err = new Error(`HTTP ${response.status}`);
        if (attempt < retries && isRetryableStatus(response.status)) {
          lastError = err;
          await sleep(retryDelayMs * 2 ** attempt, signal);
          continue;
        }
        throw err;
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (contentType.includes('text/html')) {
        throw new Error('Unexpected HTML response instead of 3D model');
      }

      const buffer = await response.arrayBuffer();
      if (buffer.byteLength === 0) {
        throw new Error('Empty model file');
      }
      return buffer;
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
        throw error;
      }
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      // Do not retry deterministic client/format failures
      if (
        /^HTTP 4\d\d$/.test(msg) &&
        msg !== 'HTTP 408' &&
        msg !== 'HTTP 429'
      ) {
        throw error;
      }
      if (msg.includes('Unexpected HTML response') || msg.includes('Empty model file')) {
        throw error;
      }
      if (attempt < retries) {
        await sleep(retryDelayMs * 2 ** attempt, signal);
      }
    }
  }

  throw lastError;
}

/**
 * Strips embedded images/textures/samplers from a GLB binary while preserving geometry,
 * node transforms, and material baseColorFactor values. Used as a fallback if a browser
 * fails to decode an embedded texture so the 3D mesh still displays cleanly.
 */
export function stripGlbTextures(buffer: ArrayBuffer): ArrayBuffer | null {
  if (buffer.byteLength < 20) return null;
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  if (magic !== 0x46546c67 || version !== 2) return null; // 'glTF'

  const jsonLen = view.getUint32(12, true);
  const jsonType = view.getUint32(16, true);
  if (jsonType !== 0x4e4f534a || 20 + jsonLen > buffer.byteLength) return null; // 'JSON'

  const jsonBytes = new Uint8Array(buffer, 20, jsonLen);
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes)) as Record<string, unknown>;
  } catch {
    return null;
  }

  let changed = false;
  for (const key of ['images', 'textures', 'samplers']) {
    if (key in doc) {
      delete doc[key];
      changed = true;
    }
  }
  if (Array.isArray(doc.materials)) {
    for (const mat of doc.materials) {
      if (!mat || typeof mat !== 'object') continue;
      const m = mat as Record<string, unknown>;
      for (const texKey of ['normalTexture', 'occlusionTexture', 'emissiveTexture']) {
        if (texKey in m) {
          delete m[texKey];
          changed = true;
        }
      }
      if (m.pbrMetallicRoughness && typeof m.pbrMetallicRoughness === 'object') {
        const pbr = m.pbrMetallicRoughness as Record<string, unknown>;
        for (const texKey of ['baseColorTexture', 'metallicRoughnessTexture']) {
          if (texKey in pbr) {
            delete pbr[texKey];
            changed = true;
          }
        }
      }
    }
  }
  if (!changed) return null;

  const newJsonRaw = new TextEncoder().encode(JSON.stringify(doc));
  const jsonPad = (4 - (newJsonRaw.length % 4)) % 4;
  const newJsonLen = newJsonRaw.length + jsonPad;

  const restOffset = 20 + jsonLen;
  const restBytes = new Uint8Array(buffer, restOffset);
  const totalLen = 12 + 8 + newJsonLen + restBytes.byteLength;

  const out = new ArrayBuffer(totalLen);
  const outView = new DataView(out);
  const outBytes = new Uint8Array(out);

  outView.setUint32(0, 0x46546c67, true);
  outView.setUint32(4, 2, true);
  outView.setUint32(8, totalLen, true);
  outView.setUint32(12, newJsonLen, true);
  outView.setUint32(16, 0x4e4f534a, true);

  outBytes.set(newJsonRaw, 20);
  for (let i = 0; i < jsonPad; i++) outBytes[20 + newJsonRaw.length + i] = 0x20;
  outBytes.set(restBytes, 20 + newJsonLen);

  return out;
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = Number.parseInt(clean[0] + clean[0], 16);
    const g = Number.parseInt(clean[1] + clean[1], 16);
    const b = Number.parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  } else if (clean.length >= 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b];
  }
  return [130, 198, 174];
}

export function linearToSrgbByte(linear: number): number {
  const clamped = Math.max(0, Math.min(1, linear));
  const srgb = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(srgb * 255)));
}

export function computeSubsampleStride(totalTriangles: number, maxTriangles: number): number {
  if (totalTriangles <= 0 || maxTriangles <= 0 || totalTriangles <= maxTriangles) return 1;
  return totalTriangles / maxTriangles;
}

export function summarizeLoadError(error: unknown, lang: string): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const trimmed = raw.trim();
  if (/^HTTP \d{3}$/.test(trimmed)) {
    return lang === 'zh' ? `资源请求返回 ${trimmed}` : `Asset request returned ${trimmed}`;
  }
  if (/Unexpected HTML/i.test(trimmed)) {
    return lang === 'zh' ? '服务器返回了非模型内容' : 'Server returned non-model content';
  }
  if (/Empty model/i.test(trimmed)) {
    return lang === 'zh' ? '模型文件为空' : 'Model file is empty';
  }
  if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(trimmed)) {
    return lang === 'zh' ? '网络连接异常，请重试' : 'Network connection failed';
  }
  if (/empty model/i.test(trimmed)) {
    return lang === 'zh' ? '模型不包含有效几何体' : 'Model contains no geometry';
  }
  return lang === 'zh' ? '模型解析失败' : 'Could not parse model';
}
