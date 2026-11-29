import { ObjectId } from "mongodb";

import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

const ALLOWED_RELEASE_REASONS = [
  "call_completed",
  "call_cancelled",
  "call_failed",
  "user_skipped",
  "permission_denied",
  "app_stopped"
];

function toObjectId(value) {
  if (value instanceof ObjectId) return value;

  if (typeof value === "string" && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }

  return null;
}

function getString(value, maxLength = 100) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");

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
    const leadId = toObjectId(body.leadId);
    const reason = getString(body.reason, 40).toLowerCase();

    if (requestedDeviceId !== String(device._id)) {
      return sendResponse(
        res,
        403,
        false,
        "Device ID does not match the paired device."
      );
    }

    if (!leadId) {
      return sendResponse(
        res,
        400,
        false,
        "A valid lead ID is required."
      );
    }

    if (!ALLOWED_RELEASE_REASONS.includes(reason)) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid release reason."
      );
    }

    const db = await connectDB();

    const company = await db.collection("companies").findOne(
      {
        _id: device.companyId,
        status: "active"
      },
      {
        projection: {
          _id: 1
        }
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

    const now = new Date();

    /*
     * Release only the claim owned by this device.
     * A different device cannot release another device's lead.
     */
    const result = await db.collection("leads").updateOne(
      {
        _id: leadId,
        companyId: device.companyId,
        callingStatus: "in_progress",
        claimedByDeviceId: device._id
      },
      {
        $set: {
          callingStatus: "pending",
          lastClaimReleaseReason: reason,
          lastClaimReleasedAt: now,
          updatedAt: now
        },
        $unset: {
          claimedByDeviceId: "",
          claimStartedAt: "",
          claimExpiresAt: ""
        }
      }
    );

    if (result.matchedCount !== 1) {
      return sendResponse(
        res,
        409,
        false,
        "Lead is not currently claimed by this device."
      );
    }

    return sendResponse(
      res,
      200,
      true,
      "Lead claim released successfully.",
      {
        leadId: String(leadId),
        deviceId: String(device._id),
        callingStatus: "pending",
        releaseReason: reason,
        releasedAt: now.toISOString()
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

    console.error("Device release lead error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to release lead claim."
    );
  }
}
