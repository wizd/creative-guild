import fs from 'node:fs';
import path from 'node:path';
import { buildZip, type ZipEntry } from './zip.ts';

export const COMPANION_EXTENSION_FILENAME = 'creative-guild-order-companion-mv3.zip';

/**
 * Explicit allowlist of extension files to bundle (zero directory traversal risk).
 */
export const COMPANION_EXTENSION_FILES = [
  'manifest.json',
  'content-guild.js',
  'content-vendor.js',
  'popup.html',
  'popup.js',
  'README.md',
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png',
] as const;

export function buildCompanionExtensionZip(rootDir = path.resolve(process.cwd(), 'companion-extension')): Buffer {
  const resolvedRoot = path.resolve(rootDir);
  const entries: ZipEntry[] = [];
  for (const rel of COMPANION_EXTENSION_FILES) {
    const full = path.resolve(resolvedRoot, rel);
    if (!full.startsWith(resolvedRoot + path.sep)) {
      throw new Error(`Unsafe extension asset path: ${rel}`);
    }
    const stat = fs.lstatSync(full);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error(`Missing or invalid extension asset: ${rel}`);
    }
    entries.push({
      name: `creative-guild-order-companion/${rel}`,
      data: fs.readFileSync(full),
    });
  }
  return buildZip(entries);
}
