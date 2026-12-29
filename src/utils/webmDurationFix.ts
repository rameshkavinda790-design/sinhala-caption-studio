/**
 * Lightweight client-side EBML WebM Duration metadata patcher (zero dependencies, low RAM).
 * Reads only the WebM header slice (first <=64 KB), writes/updates Element 0x4489 (Duration)
 * inside Segment -> Info, and re-slices the remainder without cloning the full video buffer.
 */

const EBML_ID = 0x1a45dfa3;
const SEGMENT_ID = 0x18538067;
const INFO_ID = 0x1549a966;
const TIMECODE_SCALE_ID = 0x2ad7b1;
const DURATION_ID = 0x4489;

const MAX_HEADER_SCAN_BYTES = 64 * 1024;

interface VintRead {
  value: bigint;
  length: number;
  isUnknown: boolean;
}

function readLeadingLength(firstByte: number): number {
  if (firstByte <= 0) return 0;
  for (let i = 0; i < 8; i++) {
    if ((firstByte & (0x80 >> i)) !== 0) {
      return i + 1;
    }
  }
  return 0;
}

function readElementId(buf: Uint8Array, pos: number): { id: number; length: number } | null {
  if (pos >= buf.length) return null;
  const len = readLeadingLength(buf[pos]);
  if (len === 0 || len > 4 || pos + len > buf.length) return null;
  let id = 0;
  for (let i = 0; i < len; i++) {
    id = (id * 256) + buf[pos + i];
  }
  return { id, length: len };
}

function readVintSize(buf: Uint8Array, pos: number): VintRead | null {
  if (pos >= buf.length) return null;
  const len = readLeadingLength(buf[pos]);
  if (len === 0 || len > 8 || pos + len > buf.length) return null;
  const mask = (1 << (8 - len)) - 1;
  let val = BigInt(buf[pos] & mask);
  for (let i = 1; i < len; i++) {
    val = (val << 8n) | BigInt(buf[pos + i]);
  }
  const unknownSentinel = (1n << BigInt(7 * len)) - 1n;
  return {
    value: val,
    length: len,
    isUnknown: val === unknownSentinel,
  };
}

function minVintWidth(val: bigint): number {
  for (let w = 1; w <= 8; w++) {
    const maxData = (1n << BigInt(7 * w)) - 2n;
    if (val <= maxData) return w;
  }
  return 8;
}

function encodeVintSize(val: bigint, width: number): Uint8Array {
  const out = new Uint8Array(width);
  let v = val;
  for (let i = width - 1; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  out[0] |= 1 << (8 - width);
  return out;
}

function readUintBE(buf: Uint8Array, pos: number, length: number): number {
  let val = 0;
  for (let i = 0; i < length; i++) {
    val = val * 256 + buf[pos + i];
  }
  return val;
}

function makeDurationElement(durationTicks: number): Uint8Array {
  const out = new Uint8Array(11);
  out[0] = 0x44;
  out[1] = 0x89;
  out[2] = 0x88; // VINT size = 8 bytes
  new DataView(out.buffer).setFloat64(3, durationTicks, false);
  return out;
}

/**
 * Patches WebM binary metadata bytes with the exact duration in milliseconds.
 * Safe no-op for non-WebM blobs, invalid headers, or non-positive durations.
 */
export function patchWebmHeaderBytes(headerBytes: Uint8Array, durationMs: number): Uint8Array {
  if (durationMs <= 0 || !Number.isFinite(durationMs)) return headerBytes;

  const ebmlId = readElementId(headerBytes, 0);
  if (!ebmlId || ebmlId.id !== EBML_ID) return headerBytes;
  const ebmlSize = readVintSize(headerBytes, ebmlId.length);
  if (!ebmlSize || ebmlSize.isUnknown) return headerBytes;

  const segPos = ebmlId.length + ebmlSize.length + Number(ebmlSize.value);
  const segId = readElementId(headerBytes, segPos);
  if (!segId || segId.id !== SEGMENT_ID) return headerBytes;
  const segSizePos = segPos + segId.length;
  const segSize = readVintSize(headerBytes, segSizePos);
  if (!segSize) return headerBytes;

  const segPayloadStart = segSizePos + segSize.length;
  const segSearchEnd = segSize.isUnknown
    ? headerBytes.length
    : Math.min(headerBytes.length, segPayloadStart + Number(segSize.value));

  // Scan top-level Segment children inside header slice for Info (0x1549A966)
  let cursor = segPayloadStart;
  let infoSizePos = -1;
  let infoSize: VintRead | null = null;
  let infoPayloadStart = -1;

  while (cursor < segSearchEnd) {
    const childId = readElementId(headerBytes, cursor);
    if (!childId) break;
    const childSizePos = cursor + childId.length;
    const childSize = readVintSize(headerBytes, childSizePos);
    if (!childSize) break;
    const payloadStart = childSizePos + childSize.length;

    if (childId.id === INFO_ID) {
      infoSizePos = childSizePos;
      infoSize = childSize;
      infoPayloadStart = payloadStart;
      break;
    }

    if (childSize.isUnknown) break;
    cursor = payloadStart + Number(childSize.value);
  }

  if (infoPayloadStart < 0 || !infoSize) {
    return headerBytes;
  }

  const infoEnd = infoSize.isUnknown
    ? headerBytes.length
    : Math.min(headerBytes.length, infoPayloadStart + Number(infoSize.value));

  // Inspect existing children of Info for TimecodeScale (default 1,000,000 ns = 1 ms) and Duration
  let timecodeScaleNs = 1_000_000;
  let existingDurationDataPos = -1;
  let existingDurationLen = 0;

  let infoCursor = infoPayloadStart;
  while (infoCursor < infoEnd) {
    const propId = readElementId(headerBytes, infoCursor);
    if (!propId) break;
    const propSizePos = infoCursor + propId.length;
    const propSize = readVintSize(headerBytes, propSizePos);
    if (!propSize || propSize.isUnknown) break;
    const propDataPos = propSizePos + propSize.length;
    const propLen = Number(propSize.value);
    if (propDataPos + propLen > infoEnd) break;

    if (propId.id === TIMECODE_SCALE_ID && propLen >= 1 && propLen <= 6) {
      const parsedScale = readUintBE(headerBytes, propDataPos, propLen);
      if (parsedScale > 0) timecodeScaleNs = parsedScale;
    } else if (propId.id === DURATION_ID && (propLen === 4 || propLen === 8)) {
      existingDurationDataPos = propDataPos;
      existingDurationLen = propLen;
    }

    infoCursor = propDataPos + propLen;
  }

  const durationTicks = (durationMs * 1_000_000) / timecodeScaleNs;

  // Case 1: Overwrite existing Duration float cleanly in place
  if (existingDurationDataPos >= 0) {
    const copy = new Uint8Array(headerBytes);
    const view = new DataView(copy.buffer);
    if (existingDurationLen === 4) {
      view.setFloat32(existingDurationDataPos, durationTicks, false);
    } else {
      view.setFloat64(existingDurationDataPos, durationTicks, false);
    }
    return copy;
  }

  // Case 2: Insert new 11-byte Duration element (0x4489 + 0x88 + float64) right inside Info
  const durationEl = makeDurationElement(durationTicks);
  let newInfoSizeBytes: Uint8Array = headerBytes.subarray(infoSizePos, infoPayloadStart);
  let infoSizeWidthDelta = 0;

  if (!infoSize.isUnknown) {
    const nextInfoVal = infoSize.value + BigInt(durationEl.length);
    const nextWidth = Math.max(infoSize.length, minVintWidth(nextInfoVal));
    infoSizeWidthDelta = nextWidth - infoSize.length;
    newInfoSizeBytes = encodeVintSize(nextInfoVal, nextWidth);
  }

  const segDelta = BigInt(durationEl.length + infoSizeWidthDelta);
  let newSegSizeBytes: Uint8Array = headerBytes.subarray(segSizePos, segPayloadStart);
  let segSizeWidthDelta = 0;

  if (!segSize.isUnknown) {
    const nextSegVal = segSize.value + segDelta;
    const nextSegWidth = Math.max(segSize.length, minVintWidth(nextSegVal));
    segSizeWidthDelta = nextSegWidth - segSize.length;
    newSegSizeBytes = encodeVintSize(nextSegVal, nextSegWidth);
  }

  const totalOutLen =
    headerBytes.length + durationEl.length + infoSizeWidthDelta + segSizeWidthDelta;
  const patched = new Uint8Array(totalOutLen);
  let writePos = 0;

  // Before Segment size VINT
  patched.set(headerBytes.subarray(0, segSizePos), writePos);
  writePos += segSizePos;

  // Segment size VINT
  patched.set(newSegSizeBytes, writePos);
  writePos += newSegSizeBytes.length;

  // Segment payload before Info size VINT
  patched.set(headerBytes.subarray(segPayloadStart, infoSizePos), writePos);
  writePos += infoSizePos - segPayloadStart;

  // Info size VINT
  patched.set(newInfoSizeBytes, writePos);
  writePos += newInfoSizeBytes.length;

  // Inserted Duration element
  patched.set(durationEl, writePos);
  writePos += durationEl.length;

  // Remaining Info + header bytes
  patched.set(headerBytes.subarray(infoPayloadStart), writePos);

  return patched;
}

/**
 * Ensures recorded WebM Blobs carry valid EBML Duration metadata so mobile Galleries,
 * seek bars, and video editors display total duration and support scrubbing.
 */
export async function patchWebmDuration(blob: Blob, durationMs: number): Promise<Blob> {
  if (!blob.type.toLowerCase().includes('webm') || durationMs <= 0) {
    return blob;
  }
  try {
    const scanLen = Math.min(blob.size, MAX_HEADER_SCAN_BYTES);
    const headerBuf = new Uint8Array(await blob.slice(0, scanLen).arrayBuffer());
    const patchedHeader = patchWebmHeaderBytes(headerBuf, durationMs);
    if (patchedHeader === headerBuf) {
      return blob;
    }
    return new Blob([patchedHeader as Uint8Array<ArrayBuffer>, blob.slice(scanLen)], {
      type: blob.type || 'video/webm',
    });
  } catch {
    return blob;
  }
}
