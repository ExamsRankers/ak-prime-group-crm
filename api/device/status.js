import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

function getString(value, maxLength = 100) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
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

    if (
      !requestedDeviceId ||
      requestedDeviceId !== String(device._id)
    ) {
      return sendResponse(
        res,
        403,
        false,
        "Device ID does not match the paired device."
      );
    }

    const db = await connectDB();

    const currentDevice = await db.collection("calling_devices").findOne(
      {
        _id: device._id,
        status: "active",
        deviceTokenHash: device.deviceTokenHash
      },
      {
        projection: {
          _id: 1,
          companyId: 1,
          status: 1,
          deviceName: 1,
          deviceIdentifier: 1,
          lastSeenAt: 1
        }
      }
    );

    if (!currentDevice) {
      return sendResponse(
        res,
        403,
        false,
        "This device is not active."
      );
    }

    const company = await db.collection("companies").findOne(
      {
        _id: currentDevice.companyId,
        status: "active"
      },
      {
        projection: {
          _id: 1,
          name: 1,
          status: 1
        }
      }
    );

    if (!company) {
      return sendResponse(
        res,
        403,
        false,
        "Your company account is inactive."
      );
    }

    return sendResponse(
      res,
      200,
      true,
      "Device status retrieved.",
      {
        device: {
          id: String(currentDevice._id),
          name: currentDevice.deviceName || "Android Calling Device",
          status: currentDevice.status,
          lastSeenAt: currentDevice.lastSeenAt || null
        },
        company: {
          id: String(company._id),
          name: company.name || ""
        },
        canCall: true,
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

    console.error("Device status error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to retrieve device status."
    );
  }
}
