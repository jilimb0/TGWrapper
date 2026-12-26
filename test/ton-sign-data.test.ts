import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  type TonSignDataVerification,
  type TonSignDataWallet,
  type VerifyTonWalletSignDataOptions,
  verifyTonWalletSignData,
} from '../src/payments/index.js';

type KeyObject = ReturnType<typeof createPrivateKey>;
type Payload = Record<string, unknown>;
type SignedData = {
  signature: string;
  address: string;
  timestamp: number;
  domain: string;
  payload: Payload;
};

const BOT_ID = 12345;
const DOMAIN = 'bot12345';
const NOW = 1_766_000_000;
const HASH_HEX = 'c7f42c0cb67815f73447a08b96176a78f4b8fca6f79d9fe93fe661e3c4eecb75';
const RAW_ADDRESS = `0:${HASH_HEX}`;
const FRIENDLY_ADDRESS = 'EQDH9CwMtngV9zRHoIuWF2p49Lj8pvedn-k_5mHjxO7LdZGN';
const FRIENDLY_TESTNET_ADDRESS = '0QDH9CwMtngV9zRHoIuWF2p49Lj8pvedn-k_5mHjxO7LdXfC';
const MASTERCHAIN_ADDRESS = `-1:${HASH_HEX}`;

const getPublicKeyHex = (key: KeyObject): string =>
  Buffer.from(createPublicKey(key).export({ format: 'jwk' }).x ?? '', 'base64url').toString('hex');

const keys = generateKeyPairSync('ed25519');
const wallet: TonSignDataWallet = {
  address: RAW_ADDRESS,
  publicKey: getPublicKeyHex(keys.privateKey),
};

/** Message layout of the Node.js verifier in the TON docs, written apart from the implementation. */
const buildFlatDigest = (data: Omit<SignedData, 'signature'>): Buffer => {
  const [workchain, hash] = data.address.split(':');
  const wc = Buffer.alloc(4);
  wc.writeInt32BE(Number(workchain));
  const domain = Buffer.from(data.domain, 'utf8');
  const domainLength = Buffer.alloc(4);
  domainLength.writeUInt32BE(domain.length);
  const timestamp = Buffer.alloc(8);
  timestamp.writeBigUInt64BE(BigInt(data.timestamp));
  const isText = data.payload['type'] === 'text';
  const content = isText
    ? Buffer.from(String(data.payload['text']), 'utf8')
    : Buffer.from(String(data.payload['bytes']), 'base64');
  const contentLength = Buffer.alloc(4);
  contentLength.writeUInt32BE(content.length);
  return createHash('sha256')
    .update(
      Buffer.concat([
        Buffer.from([0xff, 0xff]),
        Buffer.from('ton-connect/sign-data/'),
        wc,
        Buffer.from(hash ?? '', 'hex'),
        domainLength,
        domain,
        timestamp,
        Buffer.from(isText ? 'txt' : 'bin'),
        contentLength,
        content,
      ]),
    )
    .digest();
};

const signFlat = (
  overrides: Partial<Omit<SignedData, 'signature'>> = {},
  privateKey: KeyObject = keys.privateKey,
): SignedData => {
  const data = {
    address: RAW_ADDRESS,
    timestamp: NOW,
    domain: DOMAIN,
    payload: { type: 'text', text: 'challenge:42' },
    ...overrides,
  };
  return { ...data, signature: sign(null, buildFlatDigest(data), privateKey).toString('base64') };
};

const check = (
  data: unknown,
  trusted: TonSignDataWallet = wallet,
  options: VerifyTonWalletSignDataOptions = {},
): TonSignDataVerification =>
  verifyTonWalletSignData(JSON.stringify(data), BOT_ID, trusted, {
    currentTimeMs: NOW * 1000,
    ...options,
  });

const rejected = (reason: string) => ({ verified: false, reason });

// Built with @ton/core 0.63.1: key seed = 32 bytes of 0x07, 4-level tree with a shared cell.
const CELL_SCHEMA = 'message#_ text:^string flag:Bool = Message;';
const CELL_BODY = Buffer.concat([
  Buffer.from('0301c0010304', 'hex'),
  Buffer.from('01fe', 'hex'),
  Buffer.from('x'.repeat(127)),
  Buffer.from('02', 'hex'),
  Buffer.from('0092', 'hex'),
  Buffer.from('x'.repeat(73)),
  Buffer.from('01010b04', 'hex'),
  Buffer.from('000c', 'hex'),
  Buffer.from('shared'),
]);
const REFERENCE_KEY = createPrivateKey({
  key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, 7)]),
  format: 'der',
  type: 'pkcs8',
});
const REFERENCE_PUBLIC_KEY = 'ea4a6c63e29c520abef5507b132ec5f9954776aebebe7b92421eea691446d22c';
const REFERENCE_MESSAGE_HASH = '7c9e73ec75caae295e640221b86a2bed056da63fbdb9f3270f6d995b055523e4';

const CELL_WITH_CHECKSUM = Buffer.concat([
  Buffer.from('b5ee9c724101050100df00', 'hex'),
  CELL_BODY,
  Buffer.from('9591c4ae', 'hex'),
]).toString('base64');
const CELL_WITH_INDEX = Buffer.concat([
  Buffer.from('b5ee9c728101050100df000688d3d7df', 'hex'),
  CELL_BODY,
]).toString('base64');
const REFERENCE_CELL_DATA: SignedData = {
  signature:
    'g/pUMWa+GbUeQ5Rt+F1Wlve0+97s8DDFAf2luCsKwouuNCSsFo9B1BMHsezfVE/QZ52AOD2kPhCeaFEdR9XzCA==',
  address: RAW_ADDRESS,
  timestamp: NOW,
  domain: DOMAIN,
  payload: { type: 'cell', schema: CELL_SCHEMA, cell: CELL_WITH_CHECKSUM },
};
const referenceWallet: TonSignDataWallet = {
  address: RAW_ADDRESS,
  publicKey: REFERENCE_PUBLIC_KEY,
};
const withCell = (cell: string): SignedData => ({
  ...REFERENCE_CELL_DATA,
  payload: { type: 'cell', schema: CELL_SCHEMA, cell },
});

describe('verifyTonWalletSignData', () => {
  describe('valid signatures', () => {
    it('verifies a text payload and returns only the signed fields', () => {
      const payload = { type: 'text', text: 'Привіт 💎', network: '-239', from: RAW_ADDRESS };
      expect(check(signFlat({ payload }))).toEqual({
        verified: true,
        address: RAW_ADDRESS,
        domain: DOMAIN,
        timestamp: NOW,
        payload: { type: 'text', text: 'Привіт 💎' },
      });
    });

    it('verifies a binary payload', () => {
      const payload = { type: 'binary', bytes: Buffer.from([0, 255, 1, 254]).toString('base64') };
      expect(check(signFlat({ payload }))).toMatchObject({ verified: true, payload });
    });

    it('verifies a masterchain wallet', () => {
      const data = signFlat({ address: MASTERCHAIN_ADDRESS });
      expect(check(data, { ...wallet, address: MASTERCHAIN_ADDRESS }).verified).toBe(true);
    });

    it('accepts the expected address in user-friendly form', () => {
      for (const address of [FRIENDLY_ADDRESS, FRIENDLY_TESTNET_ADDRESS]) {
        expect(check(signFlat(), { ...wallet, address })).toMatchObject({
          verified: true,
          address: RAW_ADDRESS,
        });
      }
    });

    it('verifies a cell payload signed over the hash that @ton/core computes', () => {
      const signature = sign(null, Buffer.from(REFERENCE_MESSAGE_HASH, 'hex'), REFERENCE_KEY);
      expect(signature.toString('base64')).toBe(REFERENCE_CELL_DATA.signature);
      expect(getPublicKeyHex(REFERENCE_KEY)).toBe(REFERENCE_PUBLIC_KEY);
      expect(check(REFERENCE_CELL_DATA, referenceWallet)).toMatchObject({
        verified: true,
        payload: REFERENCE_CELL_DATA.payload,
      });
    });

    it('verifies a cell payload of a masterchain wallet', () => {
      const data = {
        ...REFERENCE_CELL_DATA,
        address: MASTERCHAIN_ADDRESS,
        signature:
          'SPxtPHpF9fFKg3fkdfP3sDk7/XsN+LIljfrc5KNc0Mn2mU+nw9g7KDX5Kj3WvvEIkZo/fcXGBeP1GLHr5xPJAg==',
      };
      const trusted = { ...referenceWallet, address: MASTERCHAIN_ADDRESS };
      expect(check(data, trusted).verified).toBe(true);
    });

    it('verifies the same cell serialized with an index and without a checksum', () => {
      expect(check(withCell(CELL_WITH_INDEX), referenceWallet).verified).toBe(true);
    });
  });

  describe('rejected signatures', () => {
    it('rejects a signature made with another key', () => {
      const other = generateKeyPairSync('ed25519').privateKey;
      expect(check(signFlat({}, other))).toEqual(rejected('invalid_signature'));
    });

    it('rejects a valid signature when the trusted key is different', () => {
      const publicKey = getPublicKeyHex(generateKeyPairSync('ed25519').privateKey);
      expect(check(signFlat(), { ...wallet, publicKey })).toEqual(rejected('invalid_signature'));
    });

    it('rejects a changed signature, payload, time, domain or address', () => {
      const data = signFlat();
      const signature = Buffer.from(data.signature, 'base64');
      signature[0] = (signature[0] ?? 0) ^ 1;
      expect(check({ ...data, signature: signature.toString('base64') })).toEqual(
        rejected('invalid_signature'),
      );
      expect(check({ ...data, payload: { type: 'text', text: 'challenge:43' } })).toEqual(
        rejected('invalid_signature'),
      );
      expect(check({ ...data, timestamp: NOW - 1 })).toEqual(rejected('invalid_signature'));
      expect(check({ ...signFlat({ domain: 'bot99999' }), domain: DOMAIN })).toEqual(
        rejected('invalid_signature'),
      );
      const other = signFlat({ address: MASTERCHAIN_ADDRESS });
      expect(check({ ...other, address: RAW_ADDRESS })).toEqual(rejected('invalid_signature'));
    });

    it('does not accept a text signature for a binary payload with the same bytes', () => {
      const data = signFlat({ payload: { type: 'text', text: 'abc' } });
      const bytes = Buffer.from('abc').toString('base64');
      expect(check({ ...data, payload: { type: 'binary', bytes } })).toEqual(
        rejected('invalid_signature'),
      );
    });

    it('rejects a cell payload with another schema, cell or time', () => {
      const { payload } = REFERENCE_CELL_DATA;
      const schema = `${CELL_SCHEMA} `;
      const emptyCell = 'te6ccgEBAQEAAgAAAA==';
      for (const data of [
        { ...REFERENCE_CELL_DATA, payload: { ...payload, schema } },
        withCell(emptyCell),
        { ...REFERENCE_CELL_DATA, timestamp: NOW - 1 },
      ]) {
        expect(check(data, referenceWallet)).toEqual(rejected('invalid_signature'));
      }
    });

    it('rejects the unsigned JSON that the old version called verified', () => {
      const old = { domain: DOMAIN, payload: { action: 'auth', timestamp: NOW } };
      expect(check(old)).toEqual(rejected('malformed_data'));
    });
  });

  describe('rejected context', () => {
    it('rejects signed data for a different domain', () => {
      expect(check(signFlat({ domain: 'bot99999' }))).toEqual(rejected('domain_mismatch'));
      expect(check(signFlat({ domain: 'example.com' }))).toEqual(rejected('domain_mismatch'));
    });

    it('rejects a validly signed result of another wallet address', () => {
      const address = `0:${'ab'.repeat(32)}`;
      expect(check(signFlat({ address }))).toEqual(rejected('address_mismatch'));
      expect(check(signFlat({ address: MASTERCHAIN_ADDRESS }))).toEqual(
        rejected('address_mismatch'),
      );
    });

    it('applies the default age limit of 900 seconds', () => {
      expect(check(signFlat({ timestamp: NOW - 900 })).verified).toBe(true);
      expect(check(signFlat({ timestamp: NOW - 901 }))).toEqual(rejected('expired'));
    });

    it('applies the default clock skew of 60 seconds', () => {
      expect(check(signFlat({ timestamp: NOW + 60 })).verified).toBe(true);
      expect(check(signFlat({ timestamp: NOW + 61 }))).toEqual(rejected('timestamp_in_future'));
    });

    it('uses custom time limits and the real clock by default', () => {
      const old = signFlat({ timestamp: NOW - 11 });
      expect(check(old, wallet, { maxAgeSeconds: 10 })).toEqual(rejected('expired'));
      const early = signFlat({ timestamp: NOW + 1 });
      expect(check(early, wallet, { maxClockSkewSeconds: 0 })).toEqual(
        rejected('timestamp_in_future'),
      );
      const fresh = JSON.stringify(signFlat({ timestamp: Math.floor(Date.now() / 1000) }));
      expect(verifyTonWalletSignData(fresh, BOT_ID, wallet).verified).toBe(true);
    });
  });

  describe('malformed input', () => {
    it('handles malformed JSON gracefully', () => {
      for (const signData of ['invalid-json', '', 'null', '[]', '"text"', '1']) {
        expect(verifyTonWalletSignData(signData, BOT_ID, wallet)).toEqual(
          rejected('malformed_data'),
        );
      }
      const notString = undefined as unknown as string;
      expect(verifyTonWalletSignData(notString, BOT_ID, wallet)).toEqual(
        rejected('malformed_data'),
      );
    });

    it.each([
      ['no signature', { signature: undefined }],
      ['a short signature', { signature: 'AAAA' }],
      ['a signature that is not base64', { signature: '!'.repeat(88) }],
      ['no address', { address: undefined }],
      ['a broken address', { address: '0:12' }],
      ['no timestamp', { timestamp: undefined }],
      ['a text timestamp', { timestamp: String(NOW) }],
      ['a fractional timestamp', { timestamp: NOW + 0.5 }],
      ['a negative timestamp', { timestamp: -1 }],
      ['no domain', { domain: undefined }],
      ['no payload', { payload: undefined }],
      ['a payload without a type', { payload: { text: 'a' } }],
      ['a text payload without text', { payload: { type: 'text' } }],
      ['a binary payload that is not base64', { payload: { type: 'binary', bytes: '%%%%' } }],
      ['a cell payload without a schema', { payload: { type: 'cell', cell: CELL_WITH_CHECKSUM } }],
    ])('rejects data with %s', (_name, overrides) => {
      expect(check({ ...signFlat(), ...overrides })).toEqual(rejected('malformed_data'));
    });

    it('rejects text with a lone surrogate, which would share a signature with U+FFFD', () => {
      const data = signFlat({ payload: { type: 'text', text: '\ufffd' } });
      expect(check(data).verified).toBe(true);
      expect(check({ ...data, payload: { type: 'text', text: '\ud800' } })).toEqual(
        rejected('malformed_data'),
      );
    });

    it('rejects an unsupported payload type', () => {
      expect(check(signFlat({ payload: { type: 'html', text: 'a' } }))).toEqual(
        rejected('unsupported_payload_type'),
      );
    });

    it('rejects every truncated or extended bag of cells', () => {
      const boc = Buffer.from(CELL_WITH_CHECKSUM, 'base64');
      for (let length = 1; length < boc.length; length += 1) {
        const cell = boc.subarray(0, length).toString('base64');
        expect(check(withCell(cell), referenceWallet)).toEqual(rejected('malformed_data'));
      }
      const extended = Buffer.concat([boc, Buffer.from([0])]).toString('base64');
      expect(check(withCell(extended), referenceWallet)).toEqual(rejected('malformed_data'));
    });

    it('rejects exotic cells and cells that refer to themselves', () => {
      const exotic = 'te6ccgEBAQEAAgAIAA==';
      const cyclic = 'te6ccgEBAQEAAwABAAA=';
      for (const cell of [exotic, cyclic]) {
        expect(check(withCell(cell), referenceWallet)).toEqual(rejected('malformed_data'));
      }
    });
  });

  describe('invalid arguments', () => {
    it('never verifies a call in the old two-argument form', () => {
      const oldCall = verifyTonWalletSignData as unknown as (
        signData: string,
        botId: number,
      ) => TonSignDataVerification;
      expect(oldCall(JSON.stringify(signFlat()), BOT_ID)).toEqual(rejected('invalid_arguments'));
    });

    it('rejects a broken trusted key or address', () => {
      const wrongChecksum = FRIENDLY_ADDRESS.replace(/N$/, 'M');
      for (const trusted of [
        { ...wallet, publicKey: '' },
        { ...wallet, publicKey: 'zz'.repeat(32) },
        { ...wallet, publicKey: `${wallet.publicKey}00` },
        { ...wallet, address: '' },
        { ...wallet, address: wrongChecksum },
      ]) {
        expect(check(signFlat(), trusted)).toEqual(rejected('invalid_arguments'));
      }
    });

    it('rejects a broken bot id or time limit', () => {
      const signData = JSON.stringify(signFlat());
      for (const botId of ['', 'undefined', Number.NaN, -1]) {
        expect(verifyTonWalletSignData(signData, botId, wallet)).toEqual(
          rejected('invalid_arguments'),
        );
      }
      for (const options of [
        { maxAgeSeconds: Number.NaN },
        { maxAgeSeconds: Number.POSITIVE_INFINITY },
        { maxClockSkewSeconds: -1 },
        { currentTimeMs: Number.NaN },
      ]) {
        expect(check(signFlat(), wallet, options)).toEqual(rejected('invalid_arguments'));
      }
    });
  });
});
