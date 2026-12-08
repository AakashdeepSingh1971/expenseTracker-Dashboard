import { test } from "node:test";
import assert from "node:assert/strict";
import { createKeyBundle, encryptJSON, newGroupKey, wrapGroupKey } from "../crypto.ts";
import { backupSchema, entrySchema, keyBundleSchema, putKeysSchema, signupSchema, wrappedGroupKeySchema } from "./schemas.ts";

test("a real key bundle passes validation", async () => {
  const { bundle } = await createKeyBundle("a long passphrase");
  assert.ok(keyBundleSchema.safeParse(bundle).success);
  assert.ok(putKeysSchema.safeParse({ mode: "create", bundle }).success);
});

test("a public key that carries its private part ('d') is rejected", async () => {
  const { bundle } = await createKeyBundle("a long passphrase");
  const leaky = { ...bundle, publicKey: { ...bundle.publicKey, d: "secret-private-scalar" } };
  assert.equal(keyBundleSchema.safeParse(leaky).success, false);
});

test("weak PBKDF2 iteration counts are rejected", async () => {
  const { bundle } = await createKeyBundle("a long passphrase");
  const weak = { ...bundle, passWrapped: { ...bundle.passWrapped, iterations: 1000 } };
  assert.equal(keyBundleSchema.safeParse(weak).success, false);
});

test("a real wrapped group key and entry pass; junk does not", async () => {
  const { bundle } = await createKeyBundle("pass phrase!");
  const gk = await newGroupKey();
  assert.ok(wrappedGroupKeySchema.safeParse(await wrapGroupKey(gk, bundle.publicKey)).success);
  assert.ok(entrySchema.safeParse({ data: await encryptJSON(gk, { amount: 100 }) }).success);
  assert.equal(entrySchema.safeParse({ data: { iv: "not base64!", ct: "abc=" } }).success, false);
  assert.equal(entrySchema.safeParse({ data: { iv: "AAAA", ct: "A".repeat(20_004) } }).success, false);
  assert.equal(entrySchema.safeParse({ data: { iv: "AAAA", ct: "AAAA", extra: 1 } }).success, false);
});

test("signup normalises email and enforces password length", () => {
  const ok = signupSchema.parse({ name: " Asha ", email: " Asha@Example.COM ", password: "longenough" });
  assert.equal(ok.email, "asha@example.com");
  assert.equal(ok.name, "Asha");
  assert.equal(signupSchema.safeParse({ name: "A", email: "a@b.co", password: "short" }).success, false);
  assert.equal(signupSchema.safeParse({ name: "", email: "a@b.co", password: "longenough" }).success, false);
});

// ---------- backup (sync) ----------

const sealedBackup = () => ({ iv: "A".repeat(16), ct: "B".repeat(64) });

test("backupSchema accepts a baseRev", () => {
  const out = backupSchema.parse({ data: sealedBackup(), baseRev: 3 });
  assert.equal(out.baseRev, 3);
});

test("backupSchema accepts a missing baseRev", () => {
  assert.equal(backupSchema.parse({ data: sealedBackup() }).baseRev, undefined);
});

test("backupSchema rejects a negative or fractional baseRev", () => {
  assert.equal(backupSchema.safeParse({ data: sealedBackup(), baseRev: -1 }).success, false);
  assert.equal(backupSchema.safeParse({ data: sealedBackup(), baseRev: 1.5 }).success, false);
});
