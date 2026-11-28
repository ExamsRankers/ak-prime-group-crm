import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;

/**
 * Hash a user's password before saving it to MongoDB.
 */
export async function hashPassword(password) {
  if (typeof password !== "string") {
    throw new Error("Password must be a string");
  }

  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters");
  }

  if (password.length > 128) {
    throw new Error("Password is too long");
  }

  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * Verify a login password against the saved password hash.
 */
export async function verifyPassword(password, passwordHash) {
  if (
    typeof password !== "string" ||
    typeof passwordHash !== "string" ||
    !passwordHash
  ) {
    return false;
  }

  try {
    return await bcrypt.compare(password, passwordHash);
  } catch {
    return false;
  }
}

export default {
  hashPassword,
  verifyPassword
};
