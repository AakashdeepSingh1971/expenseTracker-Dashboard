// End-to-end encryption built only on WebCrypto (browser and Node 20+).
// The server only ever stores the outputs of this file: ciphertext and wrapped keys.
//
// Key layout (see DECISIONS.md, 2026-12-03):
//   master key (AES-256-GCM, random)
//     ├─ wrapped by PBKDF2(passphrase)      -> bundle.passWrapped
//     ├─ wrapped by PBKDF2(recovery key)    -> bundle.recoveryWrapped
//     └─ encrypts personal backups and the user's ECDH private key
//   ECDH P-256 key pair: group keys are wrapped to a member's public key
//   group key (AES-256-GCM, random): encrypts every entry in one group

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const PASSPHRASE_ITERATIONS = 600_000; // OWASP 2023 guidance for PBKDF2-SHA256
const RECOVERY_ITERATIONS = 100_000; // the recovery key itself is 160 random bits

export interface Sealed {
  iv: string; // base64
  ct: string; // base64
}

export interface WrappedSecret extends Sealed {
  salt: string;
  iterations: number;
}

export interface KeyBundle {
  v: 1;
  passWrapped: WrappedSecret;
  recoveryWrapped: WrappedSecret;
  publicKey: JsonWebKey;
  wrappedPrivateKey: Sealed;
}

export interface WrappedGroupKey extends Sealed {
  epk: JsonWebKey; // ephemeral public key used for this wrap
}

export interface UnlockedKeys {
  masterKey: CryptoKey;
  privateKey: CryptoKey;
  publicKey: JsonWebKey;
}

// ---------- encoding helpers ----------

export function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

// ---------- symmetric primitives ----------

async function importAes(raw: Uint8Array<ArrayBuffer>, extractable = false): Promise<CryptoKey> {
  return subtle.importKey("raw", raw, "AES-GCM", extractable, ["encrypt", "decrypt"]);
}

export async function sealBytes(key: CryptoKey, data: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return { iv: toB64(iv), ct: toB64(ct) };
}

export async function openBytes(key: CryptoKey, sealed: Sealed): Promise<Uint8Array<ArrayBuffer>> {
  const pt = await subtle.decrypt({ name: "AES-GCM", iv: fromB64(sealed.iv) }, key, fromB64(sealed.ct));
  return new Uint8Array(pt);
}

export async function encryptJSON(key: CryptoKey, value: unknown): Promise<Sealed> {
  return sealBytes(key, enc.encode(JSON.stringify(value)));
}

export async function decryptJSON<T>(key: CryptoKey, sealed: Sealed): Promise<T> {
  return JSON.parse(dec.decode(await openBytes(key, sealed))) as T;
}

async function deriveWrappingKey(secret: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function wrapWithSecret(raw: Uint8Array<ArrayBuffer>, secret: string, iterations: number): Promise<WrappedSecret> {
  const salt = randomBytes(16);
  const key = await deriveWrappingKey(secret, salt, iterations);
  return { ...(await sealBytes(key, raw)), salt: toB64(salt), iterations };
}

async function unwrapWithSecret(w: WrappedSecret, secret: string): Promise<Uint8Array<ArrayBuffer>> {
  const key = await deriveWrappingKey(secret, fromB64(w.salt), w.iterations);
  return openBytes(key, w);
}

// ---------- recovery key ----------

const B32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0, 1 to avoid misreading

/** 32 characters (160 bits) shown as 8 groups of 4. */
export function generateRecoveryKey(): string {
  const bytes = randomBytes(32);
  let out = "";
  for (let i = 0; i < 32; i++) out += B32[bytes[i] % 32];
  return out.match(/.{4}/g)!.join("-");
}

export function normalizeRecoveryKey(input: string): string {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.match(/.{1,4}/g)?.join("-") ?? "";
}

// ---------- account key bundle ----------

async function finishUnlock(masterRaw: Uint8Array<ArrayBuffer>, bundle: KeyBundle): Promise<UnlockedKeys> {
  const masterKey = await importAes(masterRaw);
  const pkcs8 = await openBytes(masterKey, bundle.wrappedPrivateKey);
  const privateKey = await subtle.importKey("pkcs8", pkcs8, { name: "ECDH", namedCurve: "P-256" }, false, [
    "deriveKey",
  ]);
  return { masterKey, privateKey, publicKey: bundle.publicKey };
}

/** First-time setup. The caller must show `recoveryKey` to the user once. */
export async function createKeyBundle(passphrase: string) {
  const masterRaw = randomBytes(32);
  const pair = (await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveKey",
  ])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await subtle.exportKey("pkcs8", pair.privateKey));
  const publicKey = await subtle.exportKey("jwk", pair.publicKey);
  const masterKey = await importAes(masterRaw);
  const recoveryKey = generateRecoveryKey();

  const bundle: KeyBundle = {
    v: 1,
    passWrapped: await wrapWithSecret(masterRaw, passphrase, PASSPHRASE_ITERATIONS),
    recoveryWrapped: await wrapWithSecret(masterRaw, normalizeRecoveryKey(recoveryKey), RECOVERY_ITERATIONS),
    publicKey,
    wrappedPrivateKey: await sealBytes(masterKey, pkcs8),
  };
  return { bundle, recoveryKey, keys: await finishUnlock(masterRaw, bundle) };
}

/** Throws if the passphrase is wrong (AES-GCM authentication fails). */
export async function unlockWithPassphrase(bundle: KeyBundle, passphrase: string): Promise<UnlockedKeys> {
  return finishUnlock(await unwrapWithSecret(bundle.passWrapped, passphrase), bundle);
}

/** Forgot passphrase: recovery key unlocks, and the master key is re-wrapped with a new passphrase. */
export async function recoverWithKey(bundle: KeyBundle, recoveryKey: string, newPassphrase: string) {
  const masterRaw = await unwrapWithSecret(bundle.recoveryWrapped, normalizeRecoveryKey(recoveryKey));
  const next: KeyBundle = {
    ...bundle,
    passWrapped: await wrapWithSecret(masterRaw, newPassphrase, PASSPHRASE_ITERATIONS),
  };
  return { bundle: next, keys: await finishUnlock(masterRaw, next) };
}

/** Change passphrase while knowing the current one. */
export async function changePassphrase(bundle: KeyBundle, current: string, next: string): Promise<KeyBundle> {
  const masterRaw = await unwrapWithSecret(bundle.passWrapped, current);
  return { ...bundle, passWrapped: await wrapWithSecret(masterRaw, next, PASSPHRASE_ITERATIONS) };
}

// ---------- group keys ----------

export async function newGroupKey(): Promise<CryptoKey> {
  // Extractable so any member can wrap it for a new or recovering member.
  return importAes(randomBytes(32), true);
}

async function ecdhAesKey(privateKey: CryptoKey, publicJwk: JsonWebKey): Promise<CryptoKey> {
  const pub = await subtle.importKey("jwk", publicJwk, { name: "ECDH", namedCurve: "P-256" }, false, []);
  return subtle.deriveKey({ name: "ECDH", public: pub }, privateKey, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

/** Wraps a group key so only the holder of `recipientPublicKey`'s private key can open it. */
export async function wrapGroupKey(groupKey: CryptoKey, recipientPublicKey: JsonWebKey): Promise<WrappedGroupKey> {
  const eph = (await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveKey",
  ])) as CryptoKeyPair;
  const aes = await ecdhAesKey(eph.privateKey, recipientPublicKey);
  const raw = new Uint8Array(await subtle.exportKey("raw", groupKey));
  return { ...(await sealBytes(aes, raw)), epk: await subtle.exportKey("jwk", eph.publicKey) };
}

export async function unwrapGroupKey(wrapped: WrappedGroupKey, privateKey: CryptoKey): Promise<CryptoKey> {
  const aes = await ecdhAesKey(privateKey, wrapped.epk);
  return importAes(await openBytes(aes, wrapped), true);
}
