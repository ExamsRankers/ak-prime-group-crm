import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";
import { sendResponse } from "../../lib/response.js";

function toObjectId(value) {
  if (value instanceof ObjectId) return value;

  if (typeof value === "string" && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }

  return null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendResponse(res, 405, false, "Method not allowed.");
  }

  try {
    await authenticateRequest(req);

    const user = req.user;

    if (!user || !user.companyId) {
      return sendResponse(
        res,
        403,
        false,
        "Company account is required."
      );
    }

    const allowedRoles = [
      "company_admin",
      "manager"
    ];

    if (!allowedRoles.includes(user.role)) {
      return sendResponse(
        res,
        403,
        false,
        "You do not have permission to unpair devices."
      );
    }

    const deviceId = toObjectId(req.body?.deviceId);
    const companyId = toObjectId(user.companyId);

    if (!deviceId || !companyId) {
      return sendResponse(
        res,
        400,
        false,
        "A valid device ID is required."
      );
    }

    const db = await connectDB();

    const company = await db.collection("companies").findOne(
      {
        _id: companyId,
        status: "active"
      },
      {
        projection: {
          _id: 1,
          name: 1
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

    const device = await db.collection("calling_devices").findOne(
      {
        _id: deviceId,
        companyId
      },
      {
        projection: {
          _id: 1,
          deviceName: 1,
          status: 1
        }
      }
    );

    if (!device) {
      return sendResponse(
        res,
        404,
        false,
        "Device not found in your company."
      );
    }

    await db.collection("calling_devices").updateOne(
      {
        _id: deviceId,
        companyId
      },
      {
        $unset: {
          deviceTokenHash: ""
        },
        $set: {
          pairingStatus: "unpaired",
          pairedAt: null,
          pairedBy: null,
          updatedAt: new Date()
        }
      }
    );

    await db.collection("audit_logs").insertOne({
      companyId,
      userId: toObjectId(user._id) || user._id,
      actorName: user.name || "",
      actorEmail: user.email || "",
      actorRole: user.role || "",
      action: "device.unpaired",
      module: "devices",
      description: `Device ${device.deviceName || String(device._id)} was unpaired.`,
      targetType: "calling_device",
      targetId: String(device._id),
      createdAt: new Date()
    }).catch((error) => {
      console.error("Device unpair audit log error:", error);
    });

    return sendResponse(
      res,
      200,
      true,
      "Device has been unpaired successfully.",
      {
        deviceId: String(device._id),
        pairingStatus: "unpaired",
        canCall: false
      }
    );
  } catch (error) {
    if (error?.statusCode === 401) {
      return sendResponse(
        res,
        401,
        false,
        "Authentication required."
      );
    }

    console.error("Device unpair error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to unpair this device."
    );
  }
}
