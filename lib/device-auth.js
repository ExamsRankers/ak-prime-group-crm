import { createHash, timingSafeEqual } from "node:crypto";
import { connectDB } from "./mongodb.js";

function hashToken(token) {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}

function safeCompareHashes(hashA, hashB) {
  if (
    typeof hashA !== "string" ||
    typeof hashB !== "string" ||
    hashA.length !== hashB.length
  ) {
    return false;
  }

  try {
    return timingSafeEqual(
      Buffer.from(hashA, "hex"),
      Buffer.from(hashB, "hex")
    );
  } catch {
    return false;
  }
}

function getBearerToken(req) {
  const authorization = req.headers?.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    return null;
  }

  const token = authorization.slice(7).trim();

  if (!token || token.length > 500) {
    return null;
  }

  return token;
}

export async function authenticateDeviceRequest(req) {
  const token = getBearerToken(req);

  if (!token) {
    const error = new Error("Device token required.");
    error.status = 401;
    throw error;
  }

  const tokenHash = hashToken(token);
  const db = await connectDB();

  const device = await db.collection("calling_devices").findOne({
    deviceTokenHash: tokenHash
  });

  if (!device) {
    const error = new Error("Invalid device token.");
    error.status = 401;
    throw error;
  }

  if (device.status === "blocked") {
    const error = new Error("Device has been blocked.");
    error.status = 403;
    throw error;
  }

  if (device.status !== "active") {
    const error = new Error("Device is not active.");
    error.status = 403;
    throw error;
  }

  const company = await db.collection("companies").findOne({
    _id: device.companyId,
    status: "active"
  });

  if (!company) {
    const error = new Error("Company is not active.");
    error.status = 403;
    throw error;
  }

  // Verify the stored token hash using a constant-time comparison.
  // The database query above locates the matching device record.
  if (!safeCompareHashes(device.deviceTokenHash, tokenHash)) {
    const error = new Error("Device authentication failed.");
    error.status = 401;
    throw error;
  }

  req.device = {
    id: device._id,
    companyId: device.companyId,
    deviceName: device.deviceName,
    status: device.status
  };

  req.company = {
    id: company._id,
    name: company.name || company.companyName || ""
  };

  return {
    device: req.device,
    company: req.company
  };
}
