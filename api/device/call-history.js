import { ObjectId } from "mongodb";

import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

function getString(value, maxLength = 100) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function parseDate(value) {
  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function clampNumber(value, fallback, min, max) {
  const number = Number(value);

  if (!Number.isInteger(number)) return fallback;

  return Math.min(max, Math.max(min, number));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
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

    const requestedDeviceId = getString(req.query?.deviceId, 100);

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

    const page = clampNumber(req.query?.page, 1, 1, 100000);
    const limit = clampNumber(req.query?.limit, 20, 1, 100);
    const skip = (page - 1) * limit;

    const fromDate = parseDate(req.query?.from);
    const toDate = parseDate(req.query?.to);

    if (req.query?.from && !fromDate) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid from date."
      );
    }

    if (req.query?.to && !toDate) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid to date."
      );
    }

    if (fromDate && toDate && fromDate > toDate) {
      return sendResponse(
        res,
        400,
        false,
        "From date cannot be after to date."
      );
    }

    const filter = {
      companyId: device.companyId,
      deviceId: device._id
    };

    if (fromDate || toDate) {
      filter.createdAt = {};

      if (fromDate) filter.createdAt.$gte = fromDate;
      if (toDate) filter.createdAt.$lte = toDate;
    }

    const [logs, total] = await Promise.all([
      db.collection("call_logs")
        .find(filter, {
          projection: {
            _id: 1,
            leadId: 1,
            outcome: 1,
            durationSeconds: 1,
            notes: 1,
            followUpAt: 1,
            callStartedAt: 1,
            callEndedAt: 1,
            createdAt: 1
          }
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      db.collection("call_logs").countDocuments(filter)
    ]);

    const leadIds = [
      ...new Map(
        logs
          .filter((log) => log.leadId)
          .map((log) => [String(log.leadId), log.leadId])
      ).values()
    ];

    const leads = leadIds.length
      ? await db.collection("leads")
          .find(
            {
              _id: { $in: leadIds },
              companyId: device.companyId
            },
            {
              projection: {
                _id: 1,
                name: 1,
                phone: 1
              }
            }
          )
          .toArray()
      : [];

    const leadMap = new Map(
      leads.map((lead) => [String(lead._id), lead])
    );

    const history = logs.map((log) => {
      const lead = leadMap.get(String(log.leadId));

      return {
        callId: String(log._id),
        leadId: String(log.leadId),
        leadName: lead?.name || "Lead unavailable",
        phone: lead?.phone || "",
        outcome: log.outcome || "",
        durationSeconds: log.durationSeconds || 0,
        notes: log.notes || "",
        followUpAt: log.followUpAt || null,
        callStartedAt: log.callStartedAt || null,
        callEndedAt: log.callEndedAt || null,
        createdAt: log.createdAt || null
      };
    });

    return sendResponse(
      res,
      200,
      true,
      "Call history retrieved successfully.",
      {
        history,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasNextPage: skip + logs.length < total
        },
        filters: {
          from: fromDate?.toISOString() || null,
          to: toDate?.toISOString() || null
        },
        serverTime: new Date().toISOString()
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

    console.error("Device call history error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to retrieve call history."
    );
  }
}
