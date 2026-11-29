import { ObjectId } from "mongodb";

import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

const ALLOWED_OUTCOMES = [
  "connected",
  "no_answer",
  "busy",
  "switched_off",
  "invalid_number",
  "callback_requested",
  "not_interested"
];

function toObjectId(value) {
  if (value instanceof ObjectId) return value;

  if (typeof value === "string" && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }

  return null;
}

function getString(value, maxLength = 500) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function parseDate(value) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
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

    const body = req.body || {};
    const requestedDeviceId = getString(body.deviceId, 100);

    if (requestedDeviceId !== String(device._id)) {
      return sendResponse(
        res,
        403,
        false,
        "Device ID does not match the paired device."
      );
    }

    const leadId = toObjectId(body.leadId);

    if (!leadId) {
      return sendResponse(
        res,
        400,
        false,
        "A valid lead ID is required."
      );
    }

    const outcome = getString(body.outcome, 40).toLowerCase();

    if (!ALLOWED_OUTCOMES.includes(outcome)) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid call outcome."
      );
    }

    const durationSeconds = Number(body.durationSeconds ?? 0);

    if (
      !Number.isInteger(durationSeconds) ||
      durationSeconds < 0 ||
      durationSeconds > 86400
    ) {
      return sendResponse(
        res,
        400,
        false,
        "Call duration must be between 0 and 86400 seconds."
      );
    }

    const followUpAt = parseDate(body.followUpAt);

    if (body.followUpAt && !followUpAt) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid follow-up date."
      );
    }

    if (
      outcome === "callback_requested" &&
      !followUpAt
    ) {
      return sendResponse(
        res,
        400,
        false,
        "A follow-up date is required for callback requests."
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

    const lead = await db.collection("leads").findOne(
      {
        _id: leadId,
        companyId: device.companyId
      },
      {
        projection: {
          _id: 1,
          name: 1,
          contactConsent: 1,
          contact_consent: 1,
          consentStatus: 1,
          status: 1
        }
      }
    );

    if (!lead) {
      return sendResponse(
        res,
        404,
        false,
        "Lead not found in this company."
      );
    }

    const hasConsent =
      lead.contactConsent === true ||
      lead.contact_consent === true ||
      lead.consentStatus === "consented";

    if (!hasConsent) {
      return sendResponse(
        res,
        403,
        false,
        "This lead has no recorded contact consent. Calling is blocked."
      );
    }

    const now = new Date();
    const callId = new ObjectId();

    const callLog = {
      _id: callId,
      companyId: device.companyId,
      deviceId: device._id,
      leadId,
      outcome,
      durationSeconds,
      notes: getString(body.notes, 1000),
      followUpAt,
      callStartedAt: parseDate(body.callStartedAt),
      callEndedAt: now,
      createdAt: now
    };

    await db.collection("call_logs").insertOne(callLog);

    const leadUpdate = {
      lastCalledAt: now,
      lastCallOutcome: outcome,
      updatedAt: now
    };

    if (followUpAt) {
      leadUpdate.nextFollowUpAt = followUpAt;
    }

    await db.collection("leads").updateOne(
      {
        _id: leadId,
        companyId: device.companyId
      },
      {
        $set: leadUpdate
      }
    );

    return sendResponse(
      res,
      201,
      true,
      "Call result saved successfully.",
      {
        callId: String(callId),
        leadId: String(leadId),
        outcome,
        durationSeconds,
        followUpAt: followUpAt
          ? followUpAt.toISOString()
          : null,
        savedAt: now.toISOString()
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

    console.error("Device call log error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to save call result."
    );
  }
}
