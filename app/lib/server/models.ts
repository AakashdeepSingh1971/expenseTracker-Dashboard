import mongoose, { Schema, Types, type InferSchemaType, type Model } from "mongoose";

// The server never sees amounts, notes or group names: every such field is a
// `Sealed` ({ iv, ct }) produced on the device. See app/lib/crypto.ts.

const sealed = { iv: { type: String, required: true }, ct: { type: String, required: true } };

const UserSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    // Account key bundle (wrapped master key, public key, wrapped private key). Opaque to the server.
    keyBundle: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

const BackupSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    data: { type: new Schema(sealed, { _id: false }), required: true },
    /** Bumped on every write; a write must name the rev it was based on (sync compare-and-swap). */
    rev: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

const GroupSchema = new Schema(
  {
    name: { type: new Schema(sealed, { _id: false }), required: true }, // encrypted with the group key
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

const MembershipSchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ["owner", "member"], required: true },
    // Group key wrapped to this member's public key. Null when they must be re-shared a key.
    wrappedKey: { type: Schema.Types.Mixed, default: null },
    // Set when removed or left. Access is revoked; the row stays so history shows "former member".
    removedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
MembershipSchema.index({ groupId: 1, userId: 1 }, { unique: true });
MembershipSchema.index({ userId: 1, removedAt: 1 });

const GroupEntrySchema = new Schema(
  {
    groupId: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    data: { type: new Schema(sealed, { _id: false }), required: true }, // expense or settlement, encrypted
  },
  { timestamps: true },
);
GroupEntrySchema.index({ groupId: 1, createdAt: 1 });

function model<T extends Schema>(name: string, schema: T) {
  return (mongoose.models[name] as Model<InferSchemaType<T>>) ?? mongoose.model(name, schema);
}

export const User = model("User", UserSchema);
export const Backup = model("Backup", BackupSchema);
export const Group = model("Group", GroupSchema);
export const Membership = model("Membership", MembershipSchema);
export const GroupEntry = model("GroupEntry", GroupEntrySchema);

export function isObjectId(id: string): boolean {
  return Types.ObjectId.isValid(id) && String(new Types.ObjectId(id)) === id;
}

// Fixed-window rate limit counters. Mongo's TTL monitor deletes expired windows.
const RateLimitSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, required: true, default: 0 },
  expiresAt: { type: Date, required: true },
});
RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const RateLimit = model("RateLimit", RateLimitSchema);
