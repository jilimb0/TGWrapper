declare module 'node:crypto' {
  type Ed25519PublicJwk = { kty: 'OKP'; crv: 'Ed25519'; x: string };
  type KeyObject = { readonly type: 'secret' | 'public' | 'private' };
  type Hash = { update(data: ArrayBufferView): Hash; digest(): Uint8Array };

  export function timingSafeEqual(a: ArrayBufferView, b: ArrayBufferView): boolean;
  export function createHash(algorithm: 'sha256'): Hash;
  export function createPublicKey(key: { key: Ed25519PublicJwk; format: 'jwk' }): KeyObject;
  export function verify(
    algorithm: null,
    data: ArrayBufferView,
    key: KeyObject,
    signature: ArrayBufferView,
  ): boolean;
  const cryptoDefault: {
    timingSafeEqual(a: ArrayBufferView, b: ArrayBufferView): boolean;
  };
  export default cryptoDefault;
}
