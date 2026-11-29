import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

const ALLOWED_METHODS = ["POST"];

function getString(value, maxLength = 100) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (!ALLOWED_METHODS.includes(req.method)) {
    res.setHeader("Allow", ALLOWED_METHODS.join(", "));
    return sendResponse(
      res,
      405,
      false,
      "Method not allowed."
    );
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

    const body = req.body || {};
    const requestedDeviceId = getString(body.deviceId, 100);

    if (
      !requestedDeviceId ||
      requestedDeviceId !== String(device._id)
    ) {
      return sendResponse(
        res,
        403,
        false,
        "Device ID does not match the paired device."
      );
    }

    const db = await connectDB();
    const now = new Date();

    const update = {
      lastSeenAt: now,
      updatedAt: now
    };

    const appVersion = getString(body.appVersion, 40);
    const androidVersion = getString(body.androidVersion, 40);

    if (appVersion) update.appVersion = appVersion;
    if (androidVersion) update.androidVersion = androidVersion;

    const result = await db.collection("calling_devices").updateOne(
      {
        _id: device._id,
        status: "active",
        deviceTokenHash: device.deviceTokenHash
      },
      {
        $set: update
      }
    );

    if (result.matchedCount !== 1) {
      return sendResponse(
        res,
        401,
        false,
        "Device is no longer active or paired."
      );
    }

    return sendResponse(
      res,
      200,
      true,
      "Device heartbeat received.",
      {
        deviceId: String(device._id),
        status: "active",
        serverTime: now.toISOString(),
        nextHeartbeatSeconds: 60,
        canCall: true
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

    console.error("Device heartbeat error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to process device heartbeat."
    );
  }
}
