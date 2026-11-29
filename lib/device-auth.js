import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { connectDB } from "./mongodb.js";

function sendError(res, statusCode, message) {
  return res.status(statusCode).json({
    success: false,
    message
  });
}

function getBearerToken(req) {
  const authorization = req.headers?.authorization;

  if (!authorization || typeof authorization !== "string") {
    return null;
  }

  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return null;
  }

  const token = match[1].trim();

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return null;
  }

  return token;
}

function hashDeviceToken(token) {
  return crypto
    .createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

function normalizeObjectId(value) {
  if (!value) return null;

  if (value instanceof ObjectId) {
    return value;
  }

  if (
    typeof value === "string" &&
    ObjectId.isValid(value) &&
    new ObjectId(value).toString() === value
  ) {
    return new ObjectId(value);
  }

  return null;
}

function getRequestedDeviceId(req) {
  return (
    req.body?.deviceId ||
    req.query?.deviceId ||
    null
  );
}

/**
 * Authenticate Android device using its paired device token.
 *
 * On success:
 *   req.device  = authenticated device
 *   req.company = active company
 *
 * Returns true on success and false on failure.
 */
export async function authenticateDeviceRequest(req, res) {
  try {
    const token = getBearerToken(req);

    if (!token) {
      sendError(
        res,
        401,
        "Missing or invalid device authorization token"
      );
      return false;
    }

    const tokenHash = hashDeviceToken(token);
    const db = await connectDB();

    const device = await db.collection("calling_devices").findOne({
      deviceTokenHash: tokenHash,
      status: "active",
      pairingStatus: "paired"
    });

    if (!device) {
      sendError(
        res,
        401,
        "Device authentication failed or device is not active"
      );
      return false;
    }

    if (!device.companyId) {
      sendError(
        res,
        403,
        "Device is not associated with a company"
      );
      return false;
    }

    const requestedDeviceId = getRequestedDeviceId(req);

    if (requestedDeviceId) {
      const requestedId = normalizeObjectId(requestedDeviceId);

      if (
        !requestedId ||
        !requestedId.equals(device._id)
      ) {
        sendError(
          res,
          403,
          "Device ID does not match authenticated device"
        );
        return false;
      }
    }

    const company = await db.collection("companies").findOne({
      _id: device.companyId,
      status: "active"
    });

    if (!company) {
      sendError(
        res,
        403,
        "Company is inactive or unavailable"
      );
      return false;
    }

    // Attach verified identity to the request.
    req.device = device;
    req.company = company;

    return true;

  } catch (error) {
    console.error("Device authentication error:", error);

    sendError(
      res,
      500,
      "Unable to authenticate Android device"
    );

    return false;
  }
}

export { hashDeviceToken };
