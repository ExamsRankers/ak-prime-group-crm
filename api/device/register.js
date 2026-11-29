import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";
import { sendResponse } from "../../lib/response.js";

function cleanString(value, maxLength = 180) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function getObjectId(value) {
  if (!value || !ObjectId.isValid(String(value))) return null;
  return new ObjectId(String(value));
}

function getClientInfo(req) {
  const forwarded = req.headers["x-forwarded-for"];
  const ip = typeof forwarded === "string"
    ? forwarded.split(",")[0].trim()
    : req.socket?.remoteAddress || "";

  return {
    ip: cleanString(ip, 100),
    userAgent: cleanString(req.headers["user-agent"], 300)
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendResponse(res, 405, false, "Method not allowed.");
  }

  try {
    await authenticateRequest(req);

    const user = req.user;

    if (!user || !user._id || !user.companyId) {
      return sendResponse(
        res,
        401,
        false,
        "Authenticated company user required."
      );
    }

    if (user.status !== "active") {
      return sendResponse(
        res,
        403,
        false,
        "Your account is not active."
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
        "Your role cannot register a calling device."
      );
    }

    const companyId = getObjectId(user.companyId);

    if (!companyId) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid company account."
      );
    }

    const deviceName = cleanString(req.body?.deviceName, 100);
    const deviceIdentifier = cleanString(
      req.body?.deviceIdentifier,
      180
    );

    const manufacturer = cleanString(req.body?.manufacturer, 100);
    const model = cleanString(req.body?.model, 100);
    const androidVersion = cleanString(req.body?.androidVersion, 40);
    const appVersion = cleanString(req.body?.appVersion, 40);

    if (!deviceName || !deviceIdentifier) {
      return sendResponse(
        res,
        400,
        false,
        "Device name and device identifier are required."
      );
    }

    if (!/^[a-zA-Z0-9._:-]{8,180}$/.test(deviceIdentifier)) {
      return sendResponse(
        res,
        400,
        false,
        "Device identifier must be 8-180 characters and contain only letters, numbers, dots, underscores, colons or hyphens."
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

    const devices = db.collection("calling_devices");

    await devices.createIndex(
      { deviceIdentifier: 1 },
      { unique: true, name: "unique_device_identifier" }
    );

    await devices.createIndex(
      { companyId: 1, status: 1 },
      { name: "company_device_status" }
    );

    const existing = await devices.findOne({
      deviceIdentifier
    });

    if (existing) {
      if (String(existing.companyId) !== String(companyId)) {
        return sendResponse(
          res,
          409,
          false,
          "This device identifier is already registered."
        );
      }

      return sendResponse(
        res,
        409,
        false,
        "This device is already registered for your company.",
        {
          deviceId: String(existing._id),
          status: existing.status
        }
      );
    }

    const now = new Date();
    const clientInfo = getClientInfo(req);

    const deviceDocument = {
      companyId,
      companyName: cleanString(company.name || company.companyName, 180),

      deviceName,
      deviceIdentifier,

      manufacturer,
      model,
      androidVersion,
      appVersion,

      status: "pending",
      registeredBy: getObjectId(user._id),
      registeredByName: cleanString(
        user.name || user.fullName || user.email,
        180
      ),

      lastSeenAt: null,
      activatedAt: null,
      activatedBy: null,
      blockedAt: null,
      blockedBy: null,

      registrationSource: "android_app",
      registrationIp: clientInfo.ip,
      registrationUserAgent: clientInfo.userAgent,

      createdAt: now,
      updatedAt: now
    };

    let insertResult;

    try {
      insertResult = await devices.insertOne(deviceDocument);
    } catch (error) {
      if (error?.code === 11000) {
        return sendResponse(
          res,
          409,
          false,
          "This device identifier is already registered."
        );
      }
      throw error;
    }

    // Audit logging is best-effort; device registration should not fail
    // if the audit collection is temporarily unavailable.
    try {
      await db.collection("audit_logs").insertOne({
        companyId,
        userId: getObjectId(user._id),
        actorName: cleanString(
          user.name || user.fullName || user.email,
          180
        ),
        actorEmail: cleanString(user.email, 180),
        actorRole: user.role,

        action: "device.register",
        module: "calling_devices",
        description: "Android calling device registered for admin review.",

        targetType: "calling_device",
        targetId: insertResult.insertedId,

        ip: clientInfo.ip,
        userAgent: clientInfo.userAgent,

        metadata: {
          deviceName,
          status: "pending"
        },

        createdAt: now
      });
    } catch (auditError) {
      console.error("Device registration audit error:", auditError);
    }

    return sendResponse(
      res,
      201,
      true,
      "Device registered. Waiting for administrator activation.",
      {
        device: {
          id: String(insertResult.insertedId),
          deviceName,
          status: "pending",
          companyId: String(companyId),
          createdAt: now
        }
      }
    );
  } catch (error) {
    console.error("Device registration API error:", error);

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
      "Unable to register device right now."
    );
  }
}
