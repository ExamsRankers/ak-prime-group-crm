import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

function getString(value, maxLength = 100) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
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

    const requestedDeviceId = getString(req.body?.deviceId, 100);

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

    const now = new Date();
    const claimExpiresAt = new Date(now.getTime() + 5 * 60 * 1000);

    /*
     * Atomic claim:
     * MongoDB will update only one eligible lead for this request.
     * Expired claims can be reclaimed by another device.
     */
    const result = await db.collection("leads").findOneAndUpdate(
      {
        companyId: device.companyId,
        status: {
          $nin: ["converted", "closed", "do_not_call"]
        },
        $or: [
          { contactConsent: true },
          { contact_consent: true },
          { consentStatus: "consented" }
        ],
        $and: [
          {
            $or: [
              { nextFollowUpAt: { $lte: now } },
              { nextFollowUpAt: null },
              { nextFollowUpAt: { $exists: false } }
            ]
          },
          {
            $or: [
              { callingStatus: { $ne: "in_progress" } },
              { claimExpiresAt: { $lte: now } }
            ]
          }
        ]
      },
      {
        $set: {
          callingStatus: "in_progress",
          claimedByDeviceId: device._id,
          claimStartedAt: now,
          claimExpiresAt,
          updatedAt: now
        }
      },
      {
        sort: {
          nextFollowUpAt: 1,
          createdAt: 1
        },
        returnDocument: "after",
        projection: {
          _id: 1,
          name: 1,
          phone: 1,
          alternatePhone: 1,
          city: 1,
          source: 1,
          status: 1,
          nextFollowUpAt: 1,
          claimExpiresAt: 1
        }
      }
    );

    // MongoDB driver versions may return either a document
    // directly or a result object containing .value.
    const lead = result?.value ?? result;

    if (!lead || !lead._id) {
      return sendResponse(
        res,
        200,
        true,
        "No eligible lead is available to claim.",
        {
          lead: null,
          queueEmpty: true,
          serverTime: now.toISOString()
        }
      );
    }

    return sendResponse(
      res,
      200,
      true,
      "Lead claimed successfully.",
      {
        lead: {
          id: String(lead._id),
          name: lead.name || "",
          phone: lead.phone || "",
          alternatePhone: lead.alternatePhone || "",
          city: lead.city || "",
          source: lead.source || "",
          status: lead.status || "",
          nextFollowUpAt: lead.nextFollowUpAt || null,
          claimExpiresAt: lead.claimExpiresAt
            ? new Date(lead.claimExpiresAt).toISOString()
            : claimExpiresAt.toISOString()
        },
        queueEmpty: false,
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

    console.error("Device lead claim error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to claim a calling lead."
    );
  }
}
