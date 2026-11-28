import { ObjectId } from "mongodb";
import { connectDB } from "./mongodb.js";
import { verifyAccessToken } from "./jwt.js";
import { unauthorizedError } from "./errors.js";

/**
 * Authenticate request using Bearer JWT token.
 * Sets req.user after successful authentication.
 */
export async function authenticateRequest(req) {
  const authorization = req.headers?.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    throw unauthorizedError("Authentication token is required");
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    throw unauthorizedError("Authentication token is required");
  }

  let tokenUser;

  try {
    tokenUser = await verifyAccessToken(token);
  } catch {
    throw unauthorizedError("Invalid or expired access token");
  }

  if (!ObjectId.isValid(tokenUser.userId)) {
    throw unauthorizedError("Invalid user token");
  }

  const db = await connectDB();

  const user = await db.collection("users").findOne({
    _id: new ObjectId(tokenUser.userId),
    status: "active"
  });

  if (!user) {
    throw unauthorizedError("User account is inactive or not found");
  }

  req.user = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    companyId: user.companyId ? String(user.companyId) : null
  };

  return req.user;
}

/**
 * Allow only specified roles.
 */
export function requireRole(...allowedRoles) {
  return async function roleMiddleware(req) {
    if (!req.user) {
      throw unauthorizedError("Please login first");
    }

    if (!allowedRoles.includes(req.user.role)) {
      throw unauthorizedError("You do not have permission to access this resource");
    }

    return req.user;
  };
}

export default {
  authenticateRequest,
  requireRole
};
