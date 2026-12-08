import { test } from "node:test";
import assert from "node:assert/strict";
import {
  changePassphrase,
  createKeyBundle,
  decryptJSON,
  encryptJSON,
  newGroupKey,
  normalizeRecoveryKey,
  recoverWithKey,
  unlockWithPassphrase,
  unwrapGroupKey,
  wrapGroupKey,
} from "./crypto.ts";

test("ciphertext does not contain the amount, and round-trips", async () => {
  const { keys } = await createKeyBundle("correct horse");
  const sealed = await encryptJSON(keys.masterKey, { amount: 5000, note: "chai" });
  assert.ok(!sealed.ct.includes("5000"));
  assert.deepEqual(await decryptJSON(keys.masterKey, sealed), { amount: 5000, note: "chai" });
});

test("wrong passphrase is rejected", async () => {
  const { bundle } = await createKeyBundle("right one");
  await assert.rejects(unlockWithPassphrase(bundle, "wrong one"));
});

test("recovery key restores access and sets a new passphrase", async () => {
  const { bundle, recoveryKey, keys } = await createKeyBundle("forgotten");
  const sealed = await encryptJSON(keys.masterKey, { x: 1 });
  const typed = recoveryKey.toLowerCase().replace(/-/g, " ");
  const { bundle: next } = await recoverWithKey(bundle, typed, "brand new");
  const unlocked = await unlockWithPassphrase(next, "brand new");
  assert.deepEqual(await decryptJSON(unlocked.masterKey, sealed), { x: 1 });
  await assert.rejects(unlockWithPassphrase(next, "forgotten"));
});

test("changePassphrase keeps the same master key", async () => {
  const { bundle, keys } = await createKeyBundle("old");
  const sealed = await encryptJSON(keys.masterKey, "hi");
  const next = await changePassphrase(bundle, "old", "new");
  const unlocked = await unlockWithPassphrase(next, "new");
  assert.equal(await decryptJSON(unlocked.masterKey, sealed), "hi");
});

test("group key wrapped for a member opens only with their private key", async () => {
  const alice = await createKeyBundle("a");
  const bob = await createKeyBundle("b");
  const gk = await newGroupKey();
  const entry = await encryptJSON(gk, { amount: 120000 });

  const forBob = await wrapGroupKey(gk, bob.bundle.publicKey);
  const bobsKey = await unwrapGroupKey(forBob, bob.keys.privateKey);
  assert.deepEqual(await decryptJSON(bobsKey, entry), { amount: 120000 });

  await assert.rejects(unwrapGroupKey(forBob, alice.keys.privateKey));
});

test("normalizeRecoveryKey accepts messy input", () => {
  assert.equal(normalizeRecoveryKey("abcd efgh-ijkl"), "ABCD-EFGH-IJKL");
});
