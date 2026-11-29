import { createHash } from "node:crypto";
import { connectDB } from "./mongodb.js";

/**
 * Hash a device token using SHA-256.
 * The database stores only the hash, never the original token.
 */
export function hashDeviceToken(token) {
  if (typeof token !== "string" || !token.trim()) {
    throw new Error("A valid device token is required");
  }

  return createHash("sha256")
    .update(token.trim(), "utf8")
    .digest("hex");
}

/**
 * Send a standard API authentication error.
 */
function sendAuthError(res, statusCode, message) {
  return res.status(statusCode).json({
    success: false,
    message
  });
}

/**
 * Authenticate an Android calling device.
 *
 * Expected header:
 * Authorization: Bearer DEVICE_TOKEN
 *
 * On success:
 * req.device  = authenticated device
 * req.company = authenticated company
 *
 * Returns:
 * true  = authentication successful
 * false = authentication failed; response already sent
 */
export async function authenticateDeviceRequest(req, res) {
  try {
    if (!req || !res) {
      throw new Error("Request and response objects are required");
    }

    const authorization =
      req.headers?.authorization ||
      req.headers?.Authorization;

    if (
      typeof authorization !== "string" ||
      !authorization.startsWith("Bearer ")
    ) {
      sendAuthError(
        res,
        401,
        "Device authentication token is required"
      );

      return false;
    }

    const token = authorization.slice(7).trim();

    if (token.length < 20 || token.length > 512) {
      sendAuthError(
        res,
        401,
        "Invalid device authentication token"
      );

      return false;
    }

    const tokenHash = hashDeviceToken(token);

    const db = await connectDB();

    const device = await db.collection("calling_devices").findOne({
      deviceTokenHash: tokenHash
    });

    if (!device) {
      sendAuthError(
        res,
        401,
        "Invalid or expired device token"
      );

      return false;
    }

    if (device.status !== "active") {
      sendAuthError(
        res,
        403,
        "This calling device is not active"
      );

      return false;
    }

    if (device.pairingStatus !== "paired") {
      sendAuthError(
        res,
        403,
        "This device is not paired. Please pair it again."
      );

      return false;
    }

    if (!device.companyId) {
      sendAuthError(
        res,
        403,
        "Device is not associated with a company"
      );

      return false;
    }

    const company = await db.collection("companies").findOne({
      _id: device.companyId
    });

    if (!company) {
      sendAuthError(
        res,
        403,
        "Associated company was not found"
      );

      return false;
    }

    if (company.status !== "active") {
      sendAuthError(
        res,
        403,
        "Company account is not active"
      );

      return false;
    }

    // Attach authenticated records to the request.
    req.device = device;
    req.company = company;

    return true;

  } catch (error) {
    console.error(
      "Device authentication error:",
      error.message
    );

    if (res && !res.headersSent) {
      sendAuthError(
        res,
        500,
        "Device authentication could not be completed"
      );
    }

    return false;
  }
}
