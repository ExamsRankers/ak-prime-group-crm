import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";
import { sendResponse } from "../../lib/response.js";

function toObjectId(value) {
  if (!value || !ObjectId.isValid(String(value))) {
    return null;
  }

  return new ObjectId(String(value));
}

function cleanString(value, maxLength = 50) {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim().slice(0, maxLength);
}

export default async function handler(req, res) {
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
    await authenticateRequest(req);

    const user = req.user;

    if (
      !user ||
      user.status !== "active" ||
      !user.companyId
    ) {
      return sendResponse(
        res,
        403,
        false,
        "Active company user required."
      );
    }

    const companyId = toObjectId(user.companyId);
    const deviceId = toObjectId(req.body?.deviceId);

    if (!companyId || !deviceId) {
      return sendResponse(
        res,
        400,
        false,
        "Valid deviceId is required."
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

    const device = await devices.findOne({
      _id: deviceId,
      companyId
    });

    if (!device) {
      return sendResponse(
        res,
        404,
        false,
        "Device not found for this company."
      );
    }

    if (device.status === "blocked") {
      return sendResponse(
        res,
        403,
        false,
        "This device has been blocked by an administrator.",
        {
          deviceId: String(device._id),
          status: "blocked",
          canCall: false
        }
      );
    }

    if (device.status !== "active") {
      return sendResponse(
        res,
        403,
        false,
        "Device is not active. Contact your administrator.",
        {
          deviceId: String(device._id),
          status: device.status,
          canCall: false
        }
      );
    }

    const now = new Date();

    const appVersion = cleanString(
      req.body?.appVersion,
      40
    );

    const androidVersion = cleanString(
      req.body?.androidVersion,
      40
    );

    const updateFields = {
      lastSeenAt: now,
      updatedAt: now
    };

    if (appVersion) {
      updateFields.appVersion = appVersion;
    }

    if (androidVersion) {
      updateFields.androidVersion = androidVersion;
    }

    const updateResult = await devices.updateOne(
      {
        _id: deviceId,
        companyId,
        status: "active"
      },
      {
        $set: updateFields
      }
    );

    if (updateResult.matchedCount !== 1) {
      return sendResponse(
        res,
        403,
        false,
        "Device status changed. Please check device activation."
      );
    }

    return sendResponse(
      res,
      200,
      true,
      "Device heartbeat received.",
      {
        deviceId: String(deviceId),
        status: "active",
        canCall: true,
        lastSeenAt: now,
        serverTime: now
      }
    );
  } catch (error) {
    console.error("Device heartbeat API error:", error);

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
      "Unable to process device heartbeat."
    );
  }
}
