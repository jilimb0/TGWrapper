import { createHash } from 'node:crypto';

const BOC_MAGIC = 0xb5ee9c72;
const MAX_CELL_DEPTH = 1024;
const MAX_CELL_REFS = 4;

export type CellDigest = { hash: Uint8Array; depth: number };

type RawCell = { descriptors: Uint8Array; data: Uint8Array; refs: readonly number[] };

export function concatBytes(...parts: readonly Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

/** Encodes a non-negative integer as `byteLength` big-endian bytes. */
export function uintToBytes(value: number | bigint, byteLength: number): Uint8Array {
  const hex = BigInt(value)
    .toString(16)
    .padStart(byteLength * 2, '0');
  return Uint8Array.from({ length: byteLength }, (_, i) =>
    Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  );
}

export function sha256(data: Uint8Array): Uint8Array {
  return createHash('sha256').update(data).digest();
}

/** Representation hash of an ordinary level-0 cell. `data` already carries the completion bit. */
export function hashCell(
  descriptors: Uint8Array,
  data: Uint8Array,
  refs: readonly CellDigest[],
): CellDigest {
  const depth = refs.length === 0 ? 0 : Math.max(...refs.map((ref) => ref.depth)) + 1;
  if (depth > MAX_CELL_DEPTH) throw new Error('Cell tree is too deep');
  return {
    depth,
    hash: sha256(
      concatBytes(
        descriptors,
        data,
        ...refs.map((ref) => uintToBytes(ref.depth, 2)),
        ...refs.map((ref) => ref.hash),
      ),
    ),
  };
}

/**
 * Hashes the only root of a serialized bag of cells. Throws on anything but ordinary cells in the
 * canonical order (references point forward), so cycles are impossible.
 * The optional CRC32C is not compared: the caller checks a signature over the resulting hash.
 */
export function hashBocRoot(boc: Uint8Array): CellDigest {
  let offset = 0;
  const readBytes = (length: number): Uint8Array => {
    if (offset + length > boc.length) throw new Error('Truncated bag of cells');
    offset += length;
    return boc.subarray(offset - length, offset);
  };
  const readUint = (length: number): number => {
    const value = readBytes(length).reduce((acc, byte) => acc * 256 + byte, 0);
    if (!Number.isSafeInteger(value)) throw new Error('Bag of cells field is too large');
    return value;
  };

  if (readUint(4) !== BOC_MAGIC) throw new Error('Unknown bag of cells format');
  const flags = readUint(1);
  const hasIndex = (flags & 0x80) !== 0;
  const hasChecksum = (flags & 0x40) !== 0;
  const refSize = flags & 0x07;
  const offsetSize = readUint(1);
  if ((flags & 0x18) !== 0 || refSize < 1 || refSize > 4 || offsetSize < 1 || offsetSize > 8) {
    throw new Error('Invalid bag of cells header');
  }

  const cellCount = readUint(refSize);
  const rootCount = readUint(refSize);
  const absentCount = readUint(refSize);
  const cellsSize = readUint(offsetSize);
  if (rootCount !== 1 || absentCount !== 0) throw new Error('Expected exactly one root cell');
  const rootIndex = readUint(refSize);
  if (hasIndex) readBytes(cellCount * offsetSize);

  const cellsStart = offset;
  const cells: RawCell[] = [];
  for (let index = 0; index < cellCount; index += 1) {
    const descriptors = readBytes(2);
    const refCount = descriptors[0] ?? 0;
    const dataDescriptor = descriptors[1] ?? 0;
    // Larger values mean an exotic cell, stored hashes or a non-zero level.
    if (refCount > MAX_CELL_REFS) throw new Error('Only ordinary cells are supported');
    const data = readBytes(Math.ceil(dataDescriptor / 2));
    if (dataDescriptor % 2 === 1 && ((data.at(-1) ?? 0) & 0x7f) === 0) {
      throw new Error('Invalid cell padding');
    }
    const refs = Array.from({ length: refCount }, () => readUint(refSize));
    if (refs.some((ref) => ref <= index || ref >= cellCount)) {
      throw new Error('Invalid cell reference');
    }
    cells.push({ descriptors, data, refs });
  }
  if (offset - cellsStart !== cellsSize) throw new Error('Wrong bag of cells size');
  if (hasChecksum) readBytes(4);
  if (offset !== boc.length) throw new Error('Unexpected bytes after bag of cells');

  const digests = new Map<number, CellDigest>();
  const getDigest = (index: number): CellDigest => {
    const digest = digests.get(index);
    if (!digest) throw new Error('Invalid cell reference');
    return digest;
  };
  for (let index = cells.length - 1; index >= 0; index -= 1) {
    const cell = cells[index]!;
    digests.set(index, hashCell(cell.descriptors, cell.data, cell.refs.map(getDigest)));
  }
  return getDigest(rootIndex);
}
