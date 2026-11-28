import { SignJWT, jwtVerify } from "jose";

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters");
}

const secretKey = new TextEncoder().encode(JWT_SECRET);

const tokenExpiry = process.env.JWT_EXPIRES_IN || "1d";

/**
 * Create JWT access token.
 */
export async function createAccessToken(user) {
  if (!user || !user._id) {
    throw new Error("Valid user is required to create token");
  }

  return new SignJWT({
    role: user.role,
    companyId: user.companyId ? String(user.companyId) : null
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user._id))
    .setIssuer("prime-crm")
    .setAudience("prime-crm-users")
    .setIssuedAt()
    .setExpirationTime(tokenExpiry)
    .sign(secretKey);
}

/**
 * Verify JWT access token.
 */
export async function verifyAccessToken(token) {
  if (!token || typeof token !== "string") {
    throw new Error("Access token is required");
  }

  const { payload } = await jwtVerify(token, secretKey, {
    issuer: "prime-crm",
    audience: "prime-crm-users",
    algorithms: ["HS256"]
  });

  return {
    userId: payload.sub,
    role: payload.role,
    companyId: payload.companyId || null
  };
}

export default {
  createAccessToken,
  verifyAccessToken
};
