import { randomBytes, createHash } from "node:crypto";

import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendResponse(res, 405, false, "Method not allowed.");
  }

  try {
    const device = await authenticateDeviceRequest(req);

    if (!device) {
      return sendResponse(
        res,
        401,
        false,
        "Invalid or inactive device token."
      );
    }

    const requestedDeviceId = String(req.body?.deviceId || "").trim();

    if (requestedDeviceId !== String(device._id)) {
      return sendResponse(
        res,
        403,
        false,
        "Device ID does not match the paired device."
      );
    }

    const db = await connectDB();

    const company = await db.collection("companies").findOne(
      {
        _id: device.companyId,
        status: "active"
      },
      {
        projection: { _id: 1 }
      }
    );

    if (!company) {
      return sendResponse(
        res,
        403,
        false,
        "Company account is inactive."
      );
    }

    const newToken = randomBytes(32).toString("hex");
    const newTokenHash = hashToken(newToken);
    const now = new Date();

    // Compare-and-swap: rotate only if the current token is still valid.
    const result = await db.collection("calling_devices").updateOne(
      {
        _id: device._id,
        companyId: device.companyId,
        status: "active",
        deviceTokenHash: device.deviceTokenHash
      },
      {
        $set: {
          deviceTokenHash: newTokenHash,
          tokenRotatedAt: now,
          updatedAt: now
        }
      }
    );

    if (result.matchedCount !== 1) {
      return sendResponse(
        res,
        409,
        false,
        "Device token changed. Pair the device again."
      );
    }

    return sendResponse(
      res,
      200,
      true,
      "Device token refreshed. Replace the old token immediately.",
      {
        deviceId: String(device._id),
        deviceToken: newToken,
        tokenRotatedAt: now.toISOString()
      }
    );
  } catch (error) {
    if (error?.statusCode === 401) {
      return sendResponse(
        res,
        401,
        false,
        "Device authentication failed."
      );
    }

    console.error("Device token refresh error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to refresh device token."
    );
  }
}
