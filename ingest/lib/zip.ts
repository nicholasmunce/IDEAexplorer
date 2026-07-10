/**
 * Minimal, dependency-free ZIP reader — just enough to pull one member file
 * (e.g. word/document.xml) out of an OOXML container using node:zlib.
 *
 * Supports the two compression methods OOXML actually uses: stored (0) and
 * deflate (8). No zip64, no encryption, no streaming — SPP/APR .docx files
 * are well under 1 MB, so whole-buffer reads are fine.
 */

import { inflateRawSync } from "node:zlib";

const EOCD_SIG = 0x06054b50; // end of central directory
const CEN_SIG = 0x02014b50; // central directory file header
const LOC_SIG = 0x04034b50; // local file header

export interface ZipEntry {
  name: string;
  /** 0 = stored, 8 = deflate. */
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

export function listZipEntries(buf: Buffer): ZipEntry[] {
  // The EOCD record is at the very end, preceded only by an optional comment
  // (max 64 KiB), so scan backwards for its signature.
  let eocd = -1;
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a ZIP file (no end-of-central-directory record)");

  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(off) !== CEN_SIG) throw new Error("corrupt ZIP central directory");
    const method = buf.readUInt16LE(off + 10);
    const compressedSize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localHeaderOffset = buf.readUInt32LE(off + 42);
    const name = buf.toString("utf8", off + 46, off + 46 + nameLen);
    entries.push({ name, method, compressedSize, localHeaderOffset });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Extract and decompress one member file by exact name. */
export function readZipEntry(buf: Buffer, name: string): Buffer {
  const entry = listZipEntries(buf).find((e) => e.name === name);
  if (!entry) throw new Error(`"${name}" not found in ZIP`);
  const lh = entry.localHeaderOffset;
  if (buf.readUInt32LE(lh) !== LOC_SIG) throw new Error("corrupt ZIP local file header");
  // Name/extra lengths in the local header can differ from the central
  // directory's, so re-read them here to find where the data starts.
  const nameLen = buf.readUInt16LE(lh + 26);
  const extraLen = buf.readUInt16LE(lh + 28);
  const start = lh + 30 + nameLen + extraLen;
  const data = buf.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return Buffer.from(data);
  if (entry.method === 8) return inflateRawSync(data);
  throw new Error(`unsupported ZIP compression method ${entry.method} for "${name}"`);
}
