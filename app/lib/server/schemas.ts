import { z } from "zod";

// Request body shapes. Crypto payloads are opaque, so we only bound their shape and size.

const b64 = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9+/]+={0,2}$/, "Invalid base64");

export const sealedSchema = (maxCt = 20_000) => z.object({ iv: b64(32), ct: b64(maxCt) }).strict();

// Only public EC P-256 keys. `.strict()` rejects a JWK that carries the private part ("d").
export const publicJwkSchema = z
  .object({
    kty: z.literal("EC"),
    crv: z.literal("P-256"),
    x: z.string().max(64),
    y: z.string().max(64),
    ext: z.boolean().optional(),
    key_ops: z.array(z.string()).max(4).optional(),
  })
  .strict();

const wrappedSecretSchema = sealedSchema(200).extend({
  salt: b64(64),
  iterations: z.number().int().min(100_000).max(5_000_000),
});

export const keyBundleSchema = z
  .object({
    v: z.literal(1),
    passWrapped: wrappedSecretSchema,
    recoveryWrapped: wrappedSecretSchema,
    publicKey: publicJwkSchema,
    wrappedPrivateKey: sealedSchema(1_000),
  })
  .strict();

export const wrappedGroupKeySchema = sealedSchema(200).extend({ epk: publicJwkSchema });

export const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(60),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(200),
  password: z.string().min(8, "Use at least 8 characters").max(200),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

export const putKeysSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("create"), bundle: keyBundleSchema }),
  z.object({ mode: z.literal("update-passphrase"), bundle: keyBundleSchema }),
  z.object({ mode: z.literal("reset"), bundle: keyBundleSchema }),
]);

// Vercel caps request bodies at ~4.5 MB, so a backup must fit under that.
// baseRev: the rev this device last pulled (compare-and-swap); missing only from old clients.
export const backupSchema = z.object({ data: sealedSchema(4_000_000), baseRev: z.number().int().min(0).optional() });

export const createGroupSchema = z.object({ name: sealedSchema(1_000), wrappedKey: wrappedGroupKeySchema });

export const addMemberSchema = z.object({ userId: z.string().length(24), wrappedKey: wrappedGroupKeySchema });

export const reshareSchema = z.object({ wrappedKey: wrappedGroupKeySchema });

export const entrySchema = z.object({ data: sealedSchema(20_000) });
