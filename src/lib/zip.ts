import { deflateRawSync } from 'node:zlib';

export type ZipEntry = {
  name: string;
  data: Buffer;
  /** Default true: deflate entries larger than 128 bytes unless already compressed. */
  compress?: boolean;
};

const ALREADY_COMPRESSED_EXT = new Set(['zip', '3mf', 'glb', 'png', 'jpg', 'jpeg', 'webp', 'gz', 'bz2', 'xz']);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function sanitizeZipEntryName(raw: string): string {
  const normalized = raw.replaceAll('\\', '/').replace(/^\/+/, '');
  if (!normalized || /[\x00-\x1f]/.test(normalized)) {
    throw new Error(`Invalid ZIP entry name: ${raw}`);
  }
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0 || parts.some((p) => p === '.' || p === '..')) {
    throw new Error(`Unsafe ZIP entry path: ${raw}`);
  }
  return parts.join('/');
}

function dosTimestamp(date: Date): { time: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);
  return {
    time: ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f),
    dosDate: (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f),
  };
}

/**
 * Builds a standards-compliant PKZIP 2.0 archive buffer with UTF-8 filenames
 * and optional raw-DEFLATE compression. Zero external dependencies.
 */
export function buildZip(entries: ZipEntry[], now = new Date()): Buffer {
  const { time, dosDate } = dosTimestamp(now);
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  const seenNames = new Set<string>();
  let offset = 0;

  for (const entry of entries) {
    const cleanName = sanitizeZipEntryName(entry.name);
    let finalName = cleanName;
    if (seenNames.has(finalName)) {
      const dot = cleanName.lastIndexOf('.');
      let idx = 2;
      while (seenNames.has(finalName)) {
        finalName = dot > 0 ? `${cleanName.slice(0, dot)}-${idx}${cleanName.slice(dot)}` : `${cleanName}-${idx}`;
        idx++;
      }
    }
    seenNames.add(finalName);

    const nameBuf = Buffer.from(finalName, 'utf8');
    const rawData = entry.data;
    const checksum = crc32(rawData);
    const ext = finalName.includes('.') ? finalName.slice(finalName.lastIndexOf('.') + 1).toLowerCase() : '';
    const shouldTryCompress = entry.compress !== false && rawData.length > 128 && !ALREADY_COMPRESSED_EXT.has(ext);

    let method = 0; // STORE
    let payload = rawData;
    if (shouldTryCompress) {
      const deflated = deflateRawSync(rawData, { level: 6 });
      if (deflated.length < rawData.length) {
        method = 8; // DEFLATE
        payload = deflated;
      }
    }

    const flags = 0x0800; // UTF-8 filename encoding

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed: 2.0
    localHeader.writeUInt16LE(flags, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(time, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4); // version made by: Unix / 2.0
    centralHeader.writeUInt16LE(20, 6); // version needed: 2.0
    centralHeader.writeUInt16LE(flags, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(time, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38); // external attrs (regular file 0644)
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central dir start disk
  eocd.writeUInt16LE(seenNames.size, 8);
  eocd.writeUInt16LE(seenNames.size, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDir, eocd]);
}
