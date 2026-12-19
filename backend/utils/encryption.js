import crypto from "crypto";

// AES-256-CBC helpers. Passwords are no longer stored with these (they use bcrypt);
// they are kept only to verify and upgrade accounts created by the old version,
// whose password column holds "ivHex:cipherHex".
const algorithm = "aes-256-cbc";

const getKey = () => {
  const secretHex = process.env.ENCRYPTION_SECRET || "";
  const key = Buffer.from(secretHex, "hex");
  if (key.length !== 32) {
    throw new Error("ENCRYPTION_SECRET must be 64 hex characters (32 bytes).");
  }
  return key;
};

export const isLegacyEncrypted = (value) =>
  typeof value === "string" && /^[0-9a-f]{32}:[0-9a-f]+$/i.test(value);

// 🔒 Encrypt text
export const encrypt = (text) => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(algorithm, getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(text, "utf-8"), cipher.final()]);
  return iv.toString("hex") + ":" + encrypted.toString("hex");
};

// 🔓 Decrypt text
export const decrypt = (text) => {
  const [ivHex, encryptedHex] = text.split(":");
  const decipher = crypto.createDecipheriv(algorithm, getKey(), Buffer.from(ivHex, "hex"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(encryptedHex, "hex")), decipher.final()]);
  return decrypted.toString();
};
