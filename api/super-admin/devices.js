import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

const DEVICE_COLLECTION = "calling_devices";
const COMPANY_COLLECTION = "companies";

function sendResponse(res, status, success, message, data = null) {
  return res.status(status).json({
    success,
    message,
    ...(data !== null ? { data } : {}),
  });
}

function parseBody(req) {
  if (!req.body) return {};

  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      throw new Error("Invalid JSON request body.");
    }
  }

  return req.body;
}

function validObjectId(value) {
  return typeof value === "string" && ObjectId.isValid(value);
}

function cleanText(value, maxLength = 100) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function safeDevice(device) {
  return {
    id: String(device._id),
    companyId: device.companyId
      ? String(device.companyId)
      : null,
    companyName: device.companyName || null,

    deviceName: device.deviceName || "",
    deviceModel: device.deviceModel || "",
    manufacturer: device.manufacturer || "",
    androidVersion: device.androidVersion || "",

    deviceIdentifier: device.deviceIdentifier || "",
    appVersion: device.appVersion || "",

    status: device.status || "pending",
    isActive: device.isActive === true,

    lastSeenAt: device.lastSeenAt || null,
    registeredAt: device.registeredAt || null,
    createdAt: device.createdAt || null,
    updatedAt: device.updatedAt || null,

    registeredBy: device.registeredBy || null,
  };
}

function validateCreate(body) {
  const errors = [];

  if (!validObjectId(body.companyId)) {
    errors.push("Valid companyId is required.");
  }

  const deviceName = cleanText(body.deviceName, 100);
  const deviceIdentifier = cleanText(
    body.deviceIdentifier,
    150
  );

  if (deviceName.length < 2) {
    errors.push("Device name must contain at least 2 characters.");
  }

  if (
    deviceIdentifier.length < 8 ||
    deviceIdentifier.length > 150
  ) {
    errors.push("Device identifier must contain 8 to 150 characters.");
  }

  return {
    errors,
    deviceName,
    deviceIdentifier,
  };
}

async function writeAuditLog(db, req, action, device, description) {
  try {
    await db.collection("audit_logs").insertOne({
      companyId: device.companyId || null,
      userId: String(req.user._id || req.user.id || ""),
      actorName:
        req.user.name ||
        req.user.fullName ||
        req.user.email ||
        "Super Admin",
      actorEmail: req.user.email || null,
      actorRole: "super_admin",
      action,
      module: "devices",
      description,
      targetType: "calling_device",
      targetId: String(device._id),
      ipAddress:
        req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
        req.socket?.remoteAddress ||
        null,
      userAgent: req.headers["user-agent"] || null,
      metadata: {
        deviceName: device.deviceName || "",
        deviceIdentifier: device.deviceIdentifier || "",
        status: device.status || "",
      },
      createdAt: new Date(),
    });
  } catch (error) {
    console.error("Device audit log error:", error.message);
  }
}

export default async function handler(req, res) {
  if (!["GET", "POST", "PATCH"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST, PATCH");

    return sendResponse(
      res,
      405,
      false,
      "Method not allowed."
    );
  }

  try {
    await authenticateRequest(req);

    if (req.user?.role !== "super_admin") {
      return sendResponse(
        res,
        403,
        false,
        "Super Admin access required."
      );
    }

    const db = await connectDB();
    const devices = db.collection(DEVICE_COLLECTION);
    const companies = db.collection(COMPANY_COLLECTION);

    await devices.createIndex(
      { deviceIdentifier: 1 },
      { unique: true }
    );

    await devices.createIndex({
      companyId: 1,
      status: 1,
      createdAt: -1,
    });

    await devices.createIndex({
      lastSeenAt: -1,
    });

    // GET: list devices with filters and pagination.
    if (req.method === "GET") {
      const page = Math.max(
        1,
        parseInt(req.query.page || "1", 10) || 1
      );

      const limit = Math.min(
        100,
        Math.max(
          1,
          parseInt(req.query.limit || "20", 10) || 20
        )
      );

      const search = cleanText(req.query.search, 100);
      const status = cleanText(req.query.status, 30);
      const companyId = cleanText(req.query.companyId, 50);

      const filter = {};

      if (
        status &&
        ["pending", "active", "inactive", "blocked"].includes(status)
      ) {
        filter.status = status;
      }

      if (companyId) {
        if (!validObjectId(companyId)) {
          return sendResponse(
            res,
            400,
            false,
            "Invalid companyId."
          );
        }

        filter.companyId = new ObjectId(companyId);
      }

      if (search) {
        filter.$or = [
          { deviceName: { $regex: search, $options: "i" } },
          { deviceModel: { $regex: search, $options: "i" } },
          { deviceIdentifier: { $regex: search, $options: "i" } },
          { companyName: { $regex: search, $options: "i" } },
        ];
      }

      const [total, rows, statusCounts, activeCount] =
        await Promise.all([
          devices.countDocuments(filter),

          devices
            .find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .toArray(),

          devices.aggregate([
            {
              $group: {
                _id: "$status",
                count: { $sum: 1 },
              },
            },
          ]).toArray(),

          devices.countDocuments({
            status: "active",
            isActive: true,
          }),
        ]);

      const safeRows = rows.map(safeDevice);

      return sendResponse(
        res,
        200,
        true,
        "Devices loaded successfully.",
        {
          devices: safeRows,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
          },
          summary: {
            total: await devices.countDocuments({}),
            active: activeCount,
            statuses: Object.fromEntries(
              statusCounts.map(item => [
                item._id || "unknown",
                item.count,
              ])
            ),
          },
        }
      );
    }

    // POST: create a device record for a company.
    if (req.method === "POST") {
      const body = parseBody(req);

      const {
        errors,
        deviceName,
        deviceIdentifier,
      } = validateCreate(body);

      if (errors.length) {
        return sendResponse(
          res,
          400,
          false,
          "Please correct the device information.",
          { errors }
        );
      }

      const company = await companies.findOne({
        _id: new ObjectId(body.companyId),
      });

      if (!company) {
        return sendResponse(
          res,
          404,
          false,
          "Company not found."
        );
      }

      if (company.status !== "active") {
        return sendResponse(
          res,
          400,
          false,
          "Only active companies can register calling devices."
        );
      }

      const existing = await devices.findOne({
        deviceIdentifier,
      });

      if (existing) {
        return sendResponse(
          res,
          409,
          false,
          "This device identifier is already registered."
        );
      }

      const now = new Date();

      const device = {
        companyId: company._id,
        companyName: company.name || company.companyName || "",

        deviceName,
        deviceModel: cleanText(body.deviceModel, 100),
        manufacturer: cleanText(body.manufacturer, 100),
        androidVersion: cleanText(body.androidVersion, 50),

        deviceIdentifier,
        appVersion: cleanText(body.appVersion, 50),

        status: "pending",
        isActive: false,

        registeredAt: now,
        lastSeenAt: null,

        registeredBy: String(
          req.user._id || req.user.id || ""
        ),

        createdAt: now,
        updatedAt: now,
      };

      const result = await devices.insertOne(device);

      device._id = result.insertedId;

      await writeAuditLog(
        db,
        req,
        "device.created",
        device,
        "Calling device record created."
      );

      return sendResponse(
        res,
        201,
        true,
        "Calling device registered and awaiting activation.",
        safeDevice(device)
      );
    }

    // PATCH: activate, deactivate, block or update device metadata.
    if (req.method === "PATCH") {
      const body = parseBody(req);

      const deviceId = cleanText(body.deviceId, 50);
      const action = cleanText(body.action, 30);

      if (!validObjectId(deviceId)) {
        return sendResponse(
          res,
          400,
          false,
          "Valid deviceId is required."
        );
      }

      const allowedActions = [
        "activate",
        "deactivate",
        "block",
        "unblock",
        "update",
      ];

      if (!allowedActions.includes(action)) {
        return sendResponse(
          res,
          400,
          false,
          "Invalid device action."
        );
      }

      const device = await devices.findOne({
        _id: new ObjectId(deviceId),
      });

      if (!device) {
        return sendResponse(
          res,
          404,
          false,
          "Calling device not found."
        );
      }

      const now = new Date();
      const update = {
        updatedAt: now,
      };

      if (action === "activate") {
        const company = await companies.findOne({
          _id: device.companyId,
        });

        if (!company || company.status !== "active") {
          return sendResponse(
            res,
            400,
            false,
            "Device cannot be activated because its company is not active."
          );
        }

        update.status = "active";
        update.isActive = true;
        update.activatedAt = now;
        update.activatedBy = String(
          req.user._id || req.user.id || ""
        );
      }

      if (action === "deactivate") {
        update.status = "inactive";
        update.isActive = false;
        update.deactivatedAt = now;
      }

      if (action === "block") {
        update.status = "blocked";
        update.isActive = false;
        update.blockedAt = now;
      }

      if (action === "unblock") {
        update.status = "pending";
        update.isActive = false;
        update.unblockedAt = now;
      }

      if (action === "update") {
        const allowedUpdates = [
          "deviceName",
          "deviceModel",
          "manufacturer",
          "androidVersion",
          "appVersion",
        ];

        let changed = false;

        for (const field of allowedUpdates) {
          if (body[field] === undefined) continue;

          if (typeof body[field] !== "string") {
            return sendResponse(
              res,
              400,
              false,
              `${field} must be a string.`
            );
          }

          const maxLength = field === "deviceName" ? 100 : 100;
          const value = cleanText(body[field], maxLength);

          if (field === "deviceName" && value.length < 2) {
            return sendResponse(
              res,
              400,
              false,
              "Device name must contain at least 2 characters."
            );
          }

          update[field] = value;
          changed = true;
        }

        if (!changed) {
          return sendResponse(
            res,
            400,
            false,
            "No valid device fields were provided."
          );
        }
      }

      await devices.updateOne(
        { _id: device._id },
        { $set: update }
      );

      const updatedDevice = await devices.findOne({
        _id: device._id,
      });

      await writeAuditLog(
        db,
        req,
        `device.${action}`,
        updatedDevice,
        `Calling device action: ${action}.`
      );

      return sendResponse(
        res,
        200,
        true,
        `Device ${action} successful.`,
        safeDevice(updatedDevice)
      );
    }
  } catch (error) {
    console.error("Super Admin devices API error:", error);

    if (error.message === "Invalid JSON request body.") {
      return sendResponse(
        res,
        400,
        false,
        error.message
      );
    }

    if (error.code === 11000) {
      return sendResponse(
        res,
        409,
        false,
        "Device identifier already exists."
      );
    }

    return sendResponse(
      res,
      500,
      false,
      "Unable to process calling devices."
    );
  }
}
