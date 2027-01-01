import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ASSET_DIRS, ensureDataDirs, uploadDir, type AssetDir } from './storage.ts';

export const ASSET_KINDS = ['thumb', 'model', 'file', 'image'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const KIND_TO_DIR: Record<AssetKind, AssetDir> = {
  thumb: 'thumbs',
  model: 'models',
  file: 'files',
  image: 'images',
};

export const MAX_MULTIPART_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_MCP_ASSET_BYTES = 6 * 1024 * 1024;

export const EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  stl: 'model/stl',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  pdf: 'application/pdf',
  zip: 'application/zip',
  dxf: 'application/dxf',
  step: 'model/step',
  '3mf': 'model/3mf',
  csv: 'text/csv; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
};

const KIND_EXTS: Record<AssetKind, ReadonlySet<string>> = {
  thumb: new Set(['jpg', 'jpeg', 'png', 'webp']),
  image: new Set(['jpg', 'jpeg', 'png', 'webp', 'svg']),
  model: new Set(['stl', 'glb', 'gltf', '3mf', 'step']),
  file: new Set(Object.keys(EXT_MIME)),
};

const SAFE_STORED_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,160}$/;

function isValidUtf8Text(buf: Buffer): boolean {
  if (buf.includes(0x00)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
}

function hasDisallowedBinaryHeader(buf: Buffer): boolean {
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return true; // ELF
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true; // PE/MZ
  if (buf.length >= 2 && buf[0] === 0x23 && buf[1] === 0x21) return true; // #!
  const head = buf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('<script') || head.startsWith('<svg')) {
    return true;
  }
  return false;
}

export function validateMagicBytes(ext: string, buf: Buffer): { ok: true } | { ok: false; error: string } {
  if (buf.length === 0) return { ok: false, error: 'File is empty' };
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
        ? { ok: true }
        : { ok: false, error: 'Invalid JPEG header' };
    case 'png': {
      const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      return buf.length >= 8 && sig.every((b, i) => buf[i] === b)
        ? { ok: true }
        : { ok: false, error: 'Invalid PNG header' };
    }
    case 'webp':
      return buf.length >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
        ? { ok: true }
        : { ok: false, error: 'Invalid WebP header' };
    case 'svg': {
      if (!isValidUtf8Text(buf)) return { ok: false, error: 'SVG must be valid UTF-8 text' };
      const text = buf.toString('utf8').replace(/^﻿/, '').trimStart();
      if (!/^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(text)) {
        return { ok: false, error: 'Invalid SVG root element' };
      }
      if (/<script\b|<foreignObject\b|\bon[a-z]+\s*=|javascript:|data:text\/html/i.test(text)) {
        return { ok: false, error: 'SVG contains disallowed active content' };
      }
      return { ok: true };
    }
    case 'glb':
      return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'glTF'
        ? { ok: true }
        : { ok: false, error: 'Invalid GLB header' };
    case 'gltf': {
      if (!isValidUtf8Text(buf)) return { ok: false, error: 'GLTF must be valid UTF-8 JSON' };
      try {
        const parsed = JSON.parse(buf.toString('utf8'));
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? { ok: true }
          : { ok: false, error: 'GLTF root must be a JSON object' };
      } catch {
        return { ok: false, error: 'Invalid GLTF JSON' };
      }
    }
    case 'pdf':
      return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-'
        ? { ok: true }
        : { ok: false, error: 'Invalid PDF header' };
    case 'zip':
    case '3mf':
      return buf.length >= 4 &&
        buf[0] === 0x50 &&
        buf[1] === 0x4b &&
        ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06))
        ? { ok: true }
        : { ok: false, error: `Invalid ${ext.toUpperCase()} archive header` };
    case 'stl': {
      if (hasDisallowedBinaryHeader(buf)) return { ok: false, error: 'Invalid STL content' };
      const head = buf.subarray(0, Math.min(buf.length, 256)).toString('utf8');
      if (/^\s*solid\b/i.test(head) && isValidUtf8Text(buf)) {
        if (/\bfacet\b/i.test(buf.toString('utf8')) || /\bendsolid\b/i.test(buf.toString('utf8'))) {
          return { ok: true };
        }
      }
      if (buf.length >= 84) {
        const triCount = buf.readUInt32LE(80);
        const expected = 84 + triCount * 50;
        if (buf.length === expected) return { ok: true };
      }
      return { ok: false, error: 'Invalid STL file (neither valid ASCII STL nor matching binary STL)' };
    }
    case 'step': {
      if (!isValidUtf8Text(buf)) return { ok: false, error: 'STEP must be valid UTF-8 text' };
      return buf.subarray(0, 128).toString('utf8').trimStart().startsWith('ISO-10303-21;')
        ? { ok: true }
        : { ok: false, error: 'Invalid STEP header (expected ISO-10303-21;)' };
    }
    case 'dxf': {
      if (!isValidUtf8Text(buf)) return { ok: false, error: 'DXF must be valid UTF-8 text' };
      const sample = buf.subarray(0, Math.min(buf.length, 4096)).toString('utf8');
      return /\bSECTION\b/.test(sample) || /^\s*0\r?\n/.test(sample)
        ? { ok: true }
        : { ok: false, error: 'Invalid DXF content' };
    }
    case 'csv':
    case 'md':
      return isValidUtf8Text(buf) ? { ok: true } : { ok: false, error: `Invalid UTF-8 ${ext.toUpperCase()} file` };
    default:
      return { ok: false, error: `Unsupported extension: .${ext}` };
  }
}

export function sanitizeUploadFilename(raw: string): { ext: string; safeName: string } | { error: string } {
  const base = path.basename(raw.trim().replaceAll('\\', '/'));
  if (!base || base === '.' || base === '..') return { error: 'Filename is required' };
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return { error: 'Filename must include an extension' };
  const ext = base.slice(dot + 1).toLowerCase();
  if (!Object.hasOwn(EXT_MIME, ext)) {
    return { error: `Unsupported file extension ".${ext}"` };
  }
  const stem = base
    .slice(0, dot)
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80);
  const safeName = `${stem || 'asset'}.${ext}`;
  return { ext, safeName };
}

export type SavedAsset = {
  url: string;
  filename: string;
  size_bytes: number;
  sha256: string;
  mime: string;
};

export function saveAsset(input: {
  kind: AssetKind;
  filename: string;
  data: Buffer;
  maxBytes: number;
  baseDir?: string;
}): { ok: true; asset: SavedAsset } | { ok: false; error: string; status: number } {
  if (!ASSET_KINDS.includes(input.kind)) {
    return { ok: false, error: 'kind must be one of thumb, model, file, image', status: 400 };
  }
  if (input.data.length === 0) {
    return { ok: false, error: 'File is empty', status: 400 };
  }
  if (input.data.length > input.maxBytes) {
    return {
      ok: false,
      error: `File exceeds limit of ${Math.round(input.maxBytes / (1024 * 1024))} MB`,
      status: 413,
    };
  }
  const sanitized = sanitizeUploadFilename(input.filename);
  if ('error' in sanitized) return { ok: false, error: sanitized.error, status: 400 };
  const { ext, safeName } = sanitized;
  if (!KIND_EXTS[input.kind].has(ext)) {
    return {
      ok: false,
      error: `Extension ".${ext}" is not allowed for kind "${input.kind}"`,
      status: 400,
    };
  }
  const magic = validateMagicBytes(ext, input.data);
  if (!magic.ok) return { ok: false, error: magic.error, status: 400 };

  const sha256 = createHash('sha256').update(input.data).digest('hex');
  const storedName = `${sha256.slice(0, 12)}-${safeName}`;
  const dirKey = KIND_TO_DIR[input.kind];
  const root = input.baseDir ?? uploadDir();
  ensureDataDirs({ dbFile: ':memory:', uploads: root });
  const targetDir = path.resolve(root, dirKey);
  const dest = path.resolve(targetDir, storedName);
  if (!dest.startsWith(targetDir + path.sep)) {
    return { ok: false, error: 'Invalid target path', status: 400 };
  }

  if (!fs.existsSync(dest)) {
    const tmp = path.resolve(targetDir, `.tmp-${randomUUID()}`);
    fs.writeFileSync(tmp, input.data);
    fs.renameSync(tmp, dest);
  }

  return {
    ok: true,
    asset: {
      url: `/assets/${dirKey}/${storedName}`,
      filename: storedName,
      size_bytes: input.data.length,
      sha256,
      mime: EXT_MIME[ext],
    },
  };
}

export function resolveAssetFile(
  kindDir: string,
  filename: string,
  baseDir?: string,
): { filePath: string; mime: string; ext: string } | null {
  if (!(ASSET_DIRS as readonly string[]).includes(kindDir)) return null;
  if (!SAFE_STORED_NAME.test(filename) || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return null;
  }
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return null;
  const ext = filename.slice(dot + 1).toLowerCase();
  if (!Object.hasOwn(EXT_MIME, ext)) return null;

  const root = path.resolve(baseDir ?? uploadDir(), kindDir);
  const filePath = path.resolve(root, filename);
  if (!filePath.startsWith(root + path.sep)) return null;
  return { filePath, mime: EXT_MIME[ext], ext };
}
