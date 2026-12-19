import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { decrypt, isLegacyEncrypted } from "../utils/encryption.js";

const prisma = new PrismaClient();
const BCRYPT_ROUNDS = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const signToken = (user) =>
  jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: "1h" });

const publicUser = (user) => ({ id: user.id, name: user.name, email: user.email });

// Trim only: emails stay case-sensitive, as before, so existing accounts still match.
const normEmail = (email) => (typeof email === "string" ? email.trim() : "");

// Checks a password against a stored value: bcrypt hash, or (old accounts) AES ciphertext.
const passwordMatches = async (password, stored) => {
  if (stored.startsWith("$2")) return bcrypt.compare(password, stored);
  if (isLegacyEncrypted(stored)) {
    try {
      const plain = Buffer.from(decrypt(stored));
      const given = Buffer.from(password);
      return plain.length === given.length && crypto.timingSafeEqual(plain, given);
    } catch {
      return false;
    }
  }
  return false;
};

// 🔐 Signup
export const signup = async (req, res, next) => {
  const { name, email, password } = req.body ?? {};
  const cleanEmail = normEmail(email);

  if (typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ message: "Name is required" });
  }
  if (!EMAIL_RE.test(cleanEmail)) {
    return res.status(400).json({ message: "A valid email is required" });
  }
  if (typeof password !== "string" || password.length < 6 || password.length > 72) {
    return res.status(400).json({ message: "Password must be 6 to 72 characters long" });
  }

  try {
    const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existingUser) {
      return res.status(400).json({ message: "Email already in use" });
    }

    const newUser = await prisma.user.create({
      data: { name: name.trim(), email: cleanEmail, password: await bcrypt.hash(password, BCRYPT_ROUNDS) },
    });

    return res.status(201).json({
      message: "User created successfully!",
      userId: newUser.id,
      token: signToken(newUser),
      user: publicUser(newUser),
    });
  } catch (err) {
    return next(err);
  }
};

// 🔓 Signin
export const signin = async (req, res, next) => {
  const { email, password } = req.body ?? {};
  const cleanEmail = normEmail(email);

  if (!cleanEmail || typeof password !== "string" || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  try {
    const user = await prisma.user.findUnique({ where: { email: cleanEmail } });

    // Same answer for unknown email and wrong password, so emails can't be probed.
    if (!user || !(await passwordMatches(password, user.password))) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // Upgrade accounts from the old AES storage to a bcrypt hash on first good login.
    if (!user.password.startsWith("$2")) {
      await prisma.user.update({
        where: { id: user.id },
        data: { password: await bcrypt.hash(password, BCRYPT_ROUNDS) },
      });
    }

    return res.status(200).json({ message: "Signin successful", token: signToken(user), user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
};

// 👤 Current user (needs a valid Bearer token)
export const me = async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return res.status(401).json({ message: "Unauthorized" });
    return res.json({ user: publicUser(user) });
  } catch (err) {
    return next(err);
  }
};
