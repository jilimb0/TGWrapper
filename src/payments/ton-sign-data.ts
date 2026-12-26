import { createPublicKey, verify } from 'node:crypto';
import {
  type CellDigest,
  concatBytes,
  hashBocRoot,
  hashCell,
  sha256,
  uintToBytes,
} from './ton-cell.js';

const DEFAULT_MAX_AGE_SECONDS = 900;
const DEFAULT_MAX_CLOCK_SKEW_SECONDS = 60;
const SIGN_DATA_CELL_PREFIX = 0x75569022;
const FRIENDLY_ADDRESS_TAGS: readonly number[] = [0x11, 0x51, 0x91, 0xd1];

/** The wallet whose signature is expected. Both fields must come from a source you trust. */
export type TonSignDataWallet = {
  /** Expected signer, raw (`0:<hex>`) or user-friendly. */
  address: string;
  /**
   * Hex-encoded Ed25519 public key that you already know belongs to `address`.
   * `verifyTonWalletSignData` does NOT check this link: it needs the wallet contract code or the
   * on-chain `get_public_key` getter. A wrong pair here makes `verified` meaningless.
   */
  publicKey: string;
};

export type VerifyTonWalletSignDataOptions = {
  /** Maximum signature age in seconds. Default: 900. */
  maxAgeSeconds?: number | undefined;
  /** How far in the future the signing time may be, in seconds. Default: 60. */
  maxClockSkewSeconds?: number | undefined;
  /** Reference timestamp in milliseconds. Defaults to Date.now(). */
  currentTimeMs?: number | undefined;
};

/** Only the fields that the signature covers. `network` and `from` are not signed. */
export type TonSignedPayload =
  | { type: 'text'; text: string }
  | { type: 'binary'; bytes: string }
  /** The signature covers only the CRC-32 of `schema`: compare it with the schema you requested. */
  | { type: 'cell'; schema: string; cell: string };

export type TonSignDataFailureReason =
  | 'invalid_arguments'
  | 'malformed_data'
  | 'unsupported_payload_type'
  | 'domain_mismatch'
  | 'address_mismatch'
  | 'expired'
  | 'timestamp_in_future'
  | 'invalid_signature';

export type TonSignDataVerification =
  | {
      verified: true;
      /** Signer address in raw form. */
      address: string;
      domain: string;
      /** Signing time, Unix seconds. */
      timestamp: number;
      payload: TonSignedPayload;
    }
  | { verified: false; reason: TonSignDataFailureReason };

type TonAddress = { workchain: number; hash: Uint8Array };

type SignedData = {
  signature: Uint8Array;
  address: TonAddress;
  timestamp: number;
  domain: string;
  payload: Record<string, unknown>;
};

type SigningContext = { address: TonAddress; domain: string; timestamp: number };

type PreparedPayload = {
  payload: TonSignedPayload;
  getDigest: (context: SigningContext) => Uint8Array;
};

const textEncoder = new TextEncoder();

function reject(reason: TonSignDataFailureReason): TonSignDataVerification {
  return { verified: false, reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** TextEncoder replaces lone surrogates, so two different strings could share one signature. */
function isWellFormedText(value: unknown): value is string {
  return typeof value === 'string' && !/\p{Surrogate}/u.test(value);
}

function decodeHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function decodeBase64(value: unknown): Uint8Array | undefined {
  if (typeof value !== 'string' || value.length % 4 !== 0) return undefined;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return undefined;
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

/** CRC-32 (IEEE), used by TON Connect for the TL-B schema. */
function getCrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** CRC-16/XMODEM, the checksum of user-friendly TON addresses. */
function getCrc16(data: Uint8Array): number {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
    }
  }
  return crc;
}

function parseAddress(value: unknown): TonAddress | undefined {
  if (typeof value !== 'string') return undefined;
  const raw = /^(-1|0):([0-9a-fA-F]{64})$/.exec(value);
  if (raw) return { workchain: Number(raw[1]), hash: decodeHex(raw[2] ?? '') };
  if (value.length !== 48) return undefined;

  const bytes = decodeBase64(value.replaceAll('-', '+').replaceAll('_', '/'));
  if (bytes?.length !== 36) return undefined;
  const [tag, workchain] = bytes;
  const checksum = ((bytes[34] ?? 0) << 8) | (bytes[35] ?? 0);
  if (tag === undefined || !FRIENDLY_ADDRESS_TAGS.includes(tag)) return undefined;
  if (workchain !== 0 && workchain !== 0xff) return undefined;
  if (getCrc16(bytes.subarray(0, 34)) !== checksum) return undefined;
  return { workchain: workchain === 0 ? 0 : -1, hash: bytes.slice(2, 34) };
}

function formatRawAddress(address: TonAddress): string {
  return `${address.workchain}:${toHex(address.hash)}`;
}

function parseSignedData(signData: unknown): SignedData | undefined {
  if (typeof signData !== 'string') return undefined;
  const parsed: unknown = JSON.parse(signData);
  if (!isRecord(parsed)) return undefined;

  const { timestamp, domain, payload } = parsed;
  const signature = decodeBase64(parsed['signature']);
  const address = parseAddress(parsed['address']);
  if (signature?.length !== 64 || !address || !isRecord(payload)) return undefined;
  if (typeof timestamp !== 'number' || !Number.isSafeInteger(timestamp) || timestamp < 0) {
    return undefined;
  }
  if (typeof domain !== 'string') return undefined;
  return { signature, address, timestamp, domain, payload };
}

function getFlatDigest(
  prefix: 'txt' | 'bin',
  data: Uint8Array,
  { address, domain, timestamp }: SigningContext,
): Uint8Array {
  const domainBytes = textEncoder.encode(domain);
  return sha256(
    concatBytes(
      Uint8Array.of(0xff, 0xff),
      textEncoder.encode('ton-connect/sign-data/'),
      uintToBytes(address.workchain >>> 0, 4),
      address.hash,
      uintToBytes(domainBytes.length, 4),
      domainBytes,
      uintToBytes(timestamp, 8),
      textEncoder.encode(prefix),
      uintToBytes(data.length, 4),
      data,
    ),
  );
}

function getCellDigest(
  schema: string,
  payloadCell: CellDigest,
  { address, domain, timestamp }: SigningContext,
): Uint8Array {
  // TEP-81 name of the single-label domain `bot<id>`; it always fits in one cell.
  const domainBytes = textEncoder.encode(`${domain}\0`);
  const domainCell = hashCell(Uint8Array.of(0, domainBytes.length * 2), domainBytes, []);

  // 395 bits: prefix(32) schema(32) timestamp(64) addr_std$10 anycast$0 workchain(8) hash(256),
  // then the completion bit and zeros up to 50 bytes.
  const addressBits =
    (0b100n << 264n) |
    (BigInt(address.workchain & 0xff) << 256n) |
    BigInt(`0x${toHex(address.hash)}`);
  const data = concatBytes(
    uintToBytes(SIGN_DATA_CELL_PREFIX, 4),
    uintToBytes(getCrc32(textEncoder.encode(schema)), 4),
    uintToBytes(timestamp, 8),
    uintToBytes((addressBits << 5n) | 0b10000n, 34),
  );
  return hashCell(Uint8Array.of(2, 99), data, [domainCell, payloadCell]).hash;
}

function preparePayload(payload: Record<string, unknown>): PreparedPayload | undefined {
  const { type, text, bytes, schema, cell } = payload;
  if (type === 'text') {
    if (!isWellFormedText(text)) return undefined;
    return {
      payload: { type, text },
      getDigest: (context) => getFlatDigest('txt', textEncoder.encode(text), context),
    };
  }
  if (type === 'binary') {
    const data = decodeBase64(bytes);
    if (!data || typeof bytes !== 'string') return undefined;
    return {
      payload: { type, bytes },
      getDigest: (context) => getFlatDigest('bin', data, context),
    };
  }
  if (type === 'cell') {
    const boc = decodeBase64(cell);
    if (!boc || typeof cell !== 'string' || !isWellFormedText(schema) || !schema) return undefined;
    const root = hashBocRoot(boc);
    return {
      payload: { type, schema, cell },
      getDigest: (context) => getCellDigest(schema, root, context),
    };
  }
  return undefined;
}

function isEd25519SignatureValid(
  digest: Uint8Array,
  signature: Uint8Array,
  publicKeyHex: string,
): boolean {
  const x = btoa(String.fromCharCode(...decodeHex(publicKeyHex)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
  const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });
  return verify(null, digest, key, signature);
}

function isNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Verifies `sign_data` of a `WidgetQueryTypeSignData` query (TON Connect `signData` result):
 * the Ed25519 signature by `wallet.publicKey` over the payload, signer address, domain
 * `bot<bot_id>` and signing time. Never throws: every failure is `{ verified: false, reason }`.
 *
 * NOT checked, the caller must do it:
 * - that `wallet.publicKey` belongs to `wallet.address` (see `TonSignDataWallet`);
 * - that `payload` is what you asked to sign, and that it was not used before: put a single-use
 *   challenge in it;
 * - the TON network: it is not part of the signed message.
 *
 * @see https://github.com/ton-blockchain/ton-connect/blob/main/spec/rpc.md#signdata
 */
export function verifyTonWalletSignData(
  signData: string,
  expectedBotId: string | number,
  wallet: TonSignDataWallet,
  options: VerifyTonWalletSignDataOptions = {},
): TonSignDataVerification {
  // Callers without types may still use the old two-argument form.
  const trusted: unknown = wallet;
  const settings: unknown = options;
  if (!isRecord(trusted) || !isRecord(settings)) return reject('invalid_arguments');

  const maxAgeSeconds = settings['maxAgeSeconds'] ?? DEFAULT_MAX_AGE_SECONDS;
  const maxClockSkewSeconds = settings['maxClockSkewSeconds'] ?? DEFAULT_MAX_CLOCK_SKEW_SECONDS;
  const currentTimeMs = settings['currentTimeMs'] ?? Date.now();
  const expectedAddress = parseAddress(trusted['address']);
  const publicKey = trusted['publicKey'];
  if (
    !/^\d{1,20}$/.test(String(expectedBotId)) ||
    !expectedAddress ||
    typeof publicKey !== 'string' ||
    !/^[0-9a-fA-F]{64}$/.test(publicKey) ||
    !isNonNegative(maxAgeSeconds) ||
    !isNonNegative(maxClockSkewSeconds) ||
    !isNonNegative(currentTimeMs)
  ) {
    return reject('invalid_arguments');
  }

  try {
    const data = parseSignedData(signData);
    if (!data) return reject('malformed_data');
    const { address, domain, timestamp } = data;
    if (domain !== `bot${expectedBotId}`) return reject('domain_mismatch');
    const rawAddress = formatRawAddress(address);
    if (rawAddress !== formatRawAddress(expectedAddress)) return reject('address_mismatch');

    const ageSeconds = Math.floor(currentTimeMs / 1000) - timestamp;
    if (ageSeconds > maxAgeSeconds) return reject('expired');
    if (ageSeconds < -maxClockSkewSeconds) return reject('timestamp_in_future');

    const type = data.payload['type'];
    if (typeof type !== 'string') return reject('malformed_data');
    if (type !== 'text' && type !== 'binary' && type !== 'cell') {
      return reject('unsupported_payload_type');
    }
    const prepared = preparePayload(data.payload);
    if (!prepared) return reject('malformed_data');

    const digest = prepared.getDigest({ address, domain, timestamp });
    if (!isEd25519SignatureValid(digest, data.signature, publicKey)) {
      return reject('invalid_signature');
    }
    return { verified: true, address: rawAddress, domain, timestamp, payload: prepared.payload };
  } catch {
    // Broken JSON or a broken bag of cells; the reason is the app-level error.
    return reject('malformed_data');
  }
}
