import { randomBytes, createHash } from "node:crypto";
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

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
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

    if (!user?.companyId) {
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
        "You do not have permission to pair devices."
      );
    }

    const deviceId = toObjectId(req.body?.deviceId);
    const companyId = toObjectId(user.companyId);
    const userId = toObjectId(user._id);

    if (!deviceId || !companyId || !userId) {
      return sendResponse(
        res,
        400,
        false,
        "Valid device and account information is required."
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

    if (device.status !== "active") {
      return sendResponse(
        res,
        403,
        false,
        "Only active devices can be paired."
      );
    }

    // A fresh token invalidates the previous pairing token.
    const deviceToken = randomBytes(32).toString("hex");
    const deviceTokenHash = hashToken(deviceToken);
    const now = new Date();

    const updateResult = await db.collection("calling_devices").updateOne(
      {
        _id: deviceId,
        companyId,
        status: "active"
      },
      {
        $set: {
          deviceTokenHash,
          pairingStatus: "paired",
          pairedAt: now,
          pairedBy: userId,
          updatedAt: now
        }
      }
    );

    if (updateResult.matchedCount !== 1) {
      return sendResponse(
        res,
        409,
        false,
        "Device status changed. Please try pairing again."
      );
    }

    await db.collection("audit_logs").insertOne({
      companyId,
      userId,
      actorName: user.name || "",
      actorEmail: user.email || "",
      actorRole: user.role || "",
      action: "device.paired",
      module: "devices",
      description: `Device ${device.deviceName || String(device._id)} was paired.`,
      targetType: "calling_device",
      targetId: String(device._id),
      createdAt: now
    }).catch((error) => {
      console.error("Device pairing audit log error:", error);
    });

    return sendResponse(
      res,
      200,
      true,
      "Device paired successfully. Save the token securely.",
      {
        deviceId: String(device._id),
        deviceName: device.deviceName || "Android Calling Device",
        pairingStatus: "paired",
        pairedAt: now.toISOString(),
        deviceToken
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

    console.error("Device pairing error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to pair this device."
    );
  }
}
