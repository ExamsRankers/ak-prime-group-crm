import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";
import { sendResponse } from "../../lib/response.js";

function toObjectId(value) {
  if (!value || !ObjectId.isValid(String(value))) return null;
  return new ObjectId(String(value));
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendResponse(res, 405, false, "Method not allowed.");
  }

  try {
    await authenticateRequest(req);

    const user = req.user;

    if (!user || user.status !== "active" || !user.companyId) {
      return sendResponse(
        res,
        403,
        false,
        "Active company user required."
      );
    }

    const companyId = toObjectId(user.companyId);
    const deviceId = toObjectId(req.query?.deviceId);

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

    const now = new Date();

    // Update last-seen for the app's status polling.
    // This is not a secure device-authentication heartbeat.
    if (device.status !== "blocked") {
      await devices.updateOne(
        {
          _id: deviceId,
          companyId,
          status: device.status
        },
        {
          $set: {
            lastSeenAt: now,
            updatedAt: now
          }
        }
      );
    }

    let message = "Device is awaiting administrator activation.";

    if (device.status === "active") {
      message = "Device is active.";
    } else if (device.status === "blocked") {
      message = "Device has been blocked by an administrator.";
    } else if (
      device.status === "inactive" ||
      device.status === "deactivated"
    ) {
      message = "Device is inactive.";
    }

    return sendResponse(
      res,
      200,
      true,
      message,
      {
        device: {
          id: String(device._id),
          deviceName: device.deviceName,
          status: device.status,
          companyId: String(device.companyId),
          lastSeenAt: device.status === "blocked"
            ? device.lastSeenAt || null
            : now,
          canCall: device.status === "active",
          checkedAt: now
        }
      }
    );
  } catch (error) {
    console.error("Device status API error:", error);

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
      "Unable to check device status."
    );
  }
}
