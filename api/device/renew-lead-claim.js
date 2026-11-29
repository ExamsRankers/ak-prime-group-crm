import { ObjectId } from "mongodb";

import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

const CLAIM_DURATION_MS = 5 * 60 * 1000;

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
    const newExpiry = new Date(
      now.getTime() + CLAIM_DURATION_MS
    );

    /*
     * Renew only if:
     * - lead belongs to this company
     * - lead is currently claimed
     * - this device owns the claim
     * - existing claim has not expired
     *
     * An expired claim cannot be renewed. Device must claim again.
     */
    const result = await db.collection("leads").updateOne(
      {
        _id: leadId,
        companyId: device.companyId,
        callingStatus: "in_progress",
        claimedByDeviceId: device._id,
        claimExpiresAt: {
          $gt: now
        }
      },
      {
        $set: {
          claimExpiresAt: newExpiry,
          updatedAt: now
        }
      }
    );

    if (result.matchedCount !== 1) {
      return sendResponse(
        res,
        409,
        false,
        "Claim is expired or is not owned by this device. Claim the lead again."
      );
    }

    return sendResponse(
      res,
      200,
      true,
      "Lead claim renewed successfully.",
      {
        leadId: String(leadId),
        deviceId: String(device._id),
        claimExpiresAt: newExpiry.toISOString(),
        leaseDurationSeconds: CLAIM_DURATION_MS / 1000,
        serverTime: now.toISOString()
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

    console.error("Renew lead claim error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to renew lead claim."
    );
  }
}
