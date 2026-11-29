import { createHash, randomBytes } from "node:crypto";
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

function hashToken(token) {
  return createHash("sha256")
    .update(token)
    .digest("hex");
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
        "Your role cannot pair a calling device."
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

    if (device.status !== "active") {
      return sendResponse(
        res,
        403,
        false,
        "Only an activated device can be paired."
      );
    }

    // Generate a high-entropy, device-specific secret.
    // Store only its hash in MongoDB.
    const deviceToken = randomBytes(32).toString("base64url");
    const deviceTokenHash = hashToken(deviceToken);

    const now = new Date();

    const updateResult = await devices.updateOne(
      {
        _id: deviceId,
        companyId,
        status: "active"
      },
      {
        $set: {
          deviceTokenHash,
          pairedAt: now,
          pairedBy: toObjectId(user._id),
          updatedAt: now
        }
      }
    );

    if (updateResult.matchedCount !== 1) {
      return sendResponse(
        res,
        403,
        false,
        "Device status changed. Pairing was not completed."
      );
    }

    try {
      await db.collection("audit_logs").insertOne({
        companyId,
        userId: toObjectId(user._id),
        actorName: user.name || user.fullName || user.email,
        actorEmail: user.email,
        actorRole: user.role,
        action: "device.pair",
        module: "calling_devices",
        description: "Calling device paired and device token issued.",
        targetType: "calling_device",
        targetId: deviceId,
        metadata: {
          deviceName: device.deviceName,
          tokenIssued: true
        },
        createdAt: now
      });
    } catch (auditError) {
      console.error("Device pairing audit error:", auditError);
    }

    return sendResponse(
      res,
      200,
      true,
      "Device paired. Save the device token securely.",
      {
        deviceId: String(deviceId),
        deviceToken,
        tokenType: "Bearer",
        pairedAt: now,
        note: "This token is shown only once. Store it securely on the Android device."
      }
    );
  } catch (error) {
    console.error("Device pairing API error:", error);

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
      "Unable to pair device right now."
    );
  }
}
