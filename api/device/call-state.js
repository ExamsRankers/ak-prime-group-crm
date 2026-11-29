import { ObjectId } from "mongodb";

import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

const ALLOWED_CALL_STATES = [
  "dialing",
  "ringing",
  "connected",
  "ended",
  "failed",
  "cancelled"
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
    const callState = getString(body.callState, 30).toLowerCase();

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

    if (!ALLOWED_CALL_STATES.includes(callState)) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid call state."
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

    const lead = await db.collection("leads").findOne(
      {
        _id: leadId,
        companyId: device.companyId,
        callingStatus: "in_progress",
        claimedByDeviceId: device._id
      },
      {
        projection: {
          _id: 1
        }
      }
    );

    if (!lead) {
      return sendResponse(
        res,
        409,
        false,
        "This device does not currently own the lead claim."
      );
    }

    const update = {
      currentCallState: callState,
      currentCallStateAt: now,
      updatedAt: now
    };

    if (callState === "dialing") {
      update.callAttemptStartedAt = now;
    }

    if (callState === "connected") {
      update.callConnectedAt = now;
    }

    if (
      callState === "ended" ||
      callState === "failed" ||
      callState === "cancelled"
    ) {
      update.lastCallState = callState;
      update.lastCallStateAt = now;
      update.currentCallState = "idle";
    }

    await db.collection("leads").updateOne(
      {
        _id: leadId,
        companyId: device.companyId,
        claimedByDeviceId: device._id
      },
      {
        $set: update
      }
    );

    await db.collection("calling_devices").updateOne(
      {
        _id: device._id,
        companyId: device.companyId
      },
      {
        $set: {
          currentCallState: callState,
          currentCallLeadId: leadId,
          currentCallStateAt: now,
          updatedAt: now
        }
      }
    );

    return sendResponse(
      res,
      200,
      true,
      "Call state updated.",
      {
        leadId: String(leadId),
        deviceId: String(device._id),
        callState,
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

    console.error("Device call state error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to update call state."
    );
  }
}
