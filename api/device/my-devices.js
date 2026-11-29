import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";
import { sendResponse } from "../../lib/response.js";

function toObjectId(value) {
  if (!value || !ObjectId.isValid(String(value))) return null;
  return new ObjectId(String(value));
}

function safeDevice(device) {
  return {
    id: String(device._id),
    deviceName: device.deviceName || "Calling Device",
    manufacturer: device.manufacturer || "",
    model: device.model || "",
    androidVersion: device.androidVersion || "",
    appVersion: device.appVersion || "",
    status: device.status || "pending",
    lastSeenAt: device.lastSeenAt || null,
    createdAt: device.createdAt || null,
    updatedAt: device.updatedAt || null
  };
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendResponse(res, 405, false, "Method not allowed.");
  }

  try {
    await authenticateRequest(req);

    const user = req.user;

    if (!user || user.status !== "active") {
      return sendResponse(
        res,
        403,
        false,
        "Active user account required."
      );
    }

    const allowedRoles = [
      "company_admin",
      "manager",
      "team_leader",
      "telecaller"
    ];

    if (!allowedRoles.includes(user.role)) {
      return sendResponse(
        res,
        403,
        false,
        "Your role cannot view company devices."
      );
    }

    const companyId = toObjectId(user.companyId);

    if (!companyId) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid company account."
      );
    }

    const db = await connectDB();

    const company = await db.collection("companies").findOne({
      _id: companyId,
      status: "active"
    });

    if (!company) {
      return sendResponse(
        res,
        403,
        false,
        "Company is not active."
      );
    }

    const status = typeof req.query?.status === "string"
      ? req.query.status.trim().toLowerCase()
      : "";

    const allowedStatuses = [
      "pending",
      "active",
      "inactive",
      "deactivated",
      "blocked"
    ];

    if (status && !allowedStatuses.includes(status)) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid device status filter."
      );
    }

    const page = Math.max(
      1,
      Math.min(Number.parseInt(req.query?.page, 10) || 1, 100000)
    );

    const limit = Math.max(
      1,
      Math.min(Number.parseInt(req.query?.limit, 10) || 20, 100)
    );

    const filter = { companyId };

    if (status) {
      filter.status = status;
    }

    const collection = db.collection("calling_devices");

    const [total, records, summary] = await Promise.all([
      collection.countDocuments(filter),

      collection.find(filter, {
        projection: {
          deviceIdentifier: 0,
          registrationIp: 0,
          registrationUserAgent: 0
        }
      })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),

      collection.aggregate([
        { $match: { companyId } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 }
          }
        }
      ]).toArray()
    ]);

    const statusCounts = {
      total: 0,
      pending: 0,
      active: 0,
      inactive: 0,
      deactivated: 0,
      blocked: 0
    };

    for (const item of summary) {
      const key = String(item._id || "pending").toLowerCase();

      if (Object.prototype.hasOwnProperty.call(statusCounts, key)) {
        statusCounts[key] = item.count;
      }

      statusCounts.total += item.count;
    }

    return sendResponse(
      res,
      200,
      true,
      "Company devices loaded.",
      {
        devices: records.map(safeDevice),
        summary: statusCounts,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit))
        }
      }
    );
  } catch (error) {
    console.error("My devices API error:", error);

    if (
      error?.status === 401 ||
      error?.statusCode === 401
    ) {
      return sendResponse(
        res,
        401,
        false,
        "Please log in again."
      );
    }

    return sendResponse(
      res,
      500,
      false,
      "Unable to load company devices."
    );
  }
}
