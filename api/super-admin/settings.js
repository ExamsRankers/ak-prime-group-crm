import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

const COLLECTION = "platform_settings";

const DEFAULT_SETTINGS = {
  _id: "global",
  platformName: "PRIME CRM",
  supportEmail: "",
  supportPhone: "",
  registrationEnabled: true,
  maintenanceMode: false,
  maintenanceMessage:
    "PRIME CRM is temporarily under maintenance. Please try again later.",
  defaultCurrency: "INR",
  defaultTimezone: "Asia/Kolkata",
  defaultTrialDays: 3,
  allowCompanyInvitations: true,
};

const ALLOWED_FIELDS = [
  "platformName",
  "supportEmail",
  "supportPhone",
  "registrationEnabled",
  "maintenanceMode",
  "maintenanceMessage",
  "defaultCurrency",
  "defaultTimezone",
  "defaultTrialDays",
  "allowCompanyInvitations",
];

function response(res, status, success, message, data = null) {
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

function validateSettings(input) {
  const errors = [];
  const updates = {};

  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    return {
      errors: ["Request body must be a valid object."],
      updates,
    };
  }

  const keys = Object.keys(input);

  if (keys.length === 0) {
    errors.push("At least one setting is required.");
  }

  for (const key of keys) {
    if (!ALLOWED_FIELDS.includes(key)) {
      errors.push(`Setting "${key}" cannot be updated.`);
    }
  }

  const stringRules = {
    platformName: { min: 2, max: 80 },
    supportEmail: { min: 0, max: 150 },
    supportPhone: { min: 0, max: 25 },
    maintenanceMessage: { min: 5, max: 500 },
  };

  for (const [key, rules] of Object.entries(stringRules)) {
    if (!(key in input)) continue;

    const value = input[key];

    if (typeof value !== "string") {
      errors.push(`${key} must be a string.`);
      continue;
    }

    const cleaned = value.trim();

    if (
      cleaned.length < rules.min ||
      cleaned.length > rules.max
    ) {
      errors.push(
        `${key} must contain ${rules.min} to ${rules.max} characters.`
      );
      continue;
    }

    if (
      key === "supportEmail" &&
      cleaned !== "" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)
    ) {
      errors.push("Please enter a valid support email.");
      continue;
    }

    if (
      key === "supportPhone" &&
      cleaned !== "" &&
      !/^[+0-9()\-\s]{7,25}$/.test(cleaned)
    ) {
      errors.push("Please enter a valid support phone number.");
      continue;
    }

    updates[key] = cleaned;
  }

  const booleanFields = [
    "registrationEnabled",
    "maintenanceMode",
    "allowCompanyInvitations",
  ];

  for (const key of booleanFields) {
    if (!(key in input)) continue;

    if (typeof input[key] !== "boolean") {
      errors.push(`${key} must be true or false.`);
      continue;
    }

    updates[key] = input[key];
  }

  if ("defaultCurrency" in input) {
    const currency = input.defaultCurrency;

    if (
      typeof currency !== "string" ||
      !["INR", "USD", "EUR", "GBP"].includes(currency)
    ) {
      errors.push("Unsupported currency. Use INR, USD, EUR or GBP.");
    } else {
      updates.defaultCurrency = currency;
    }
  }

  if ("defaultTimezone" in input) {
    const timezone = input.defaultTimezone;

    if (typeof timezone !== "string" || timezone.length > 80) {
      errors.push("Invalid timezone.");
    } else {
      try {
        new Intl.DateTimeFormat("en-US", {
          timeZone: timezone,
        });

        updates.defaultTimezone = timezone;
      } catch {
        errors.push("Please enter a valid IANA timezone.");
      }
    }
  }

  if ("defaultTrialDays" in input) {
    const days = input.defaultTrialDays;

    if (
      !Number.isInteger(days) ||
      days < 0 ||
      days > 365
    ) {
      errors.push("defaultTrialDays must be between 0 and 365.");
    } else {
      updates.defaultTrialDays = days;
    }
  }

  return { errors, updates };
}

function safeSettings(settings) {
  const result = { ...DEFAULT_SETTINGS };

  for (const key of ALLOWED_FIELDS) {
    if (settings?.[key] !== undefined) {
      result[key] = settings[key];
    }
  }

  delete result._id;

  return {
    ...result,
    updatedAt: settings?.updatedAt || null,
    updatedBy: settings?.updatedBy || null,
  };
}

export default async function handler(req, res) {
  if (!["GET", "PATCH"].includes(req.method)) {
    res.setHeader("Allow", "GET, PATCH");
    return response(
      res,
      405,
      false,
      "Method not allowed."
    );
  }

  try {
    await authenticateRequest(req);

    if (req.user?.role !== "super_admin") {
      return response(
        res,
        403,
        false,
        "Super Admin access required."
      );
    }

    const db = await connectDB();
    const settingsCollection = db.collection(COLLECTION);

    if (req.method === "GET") {
      let settings = await settingsCollection.findOne({
        _id: "global",
      });

      if (!settings) {
        await settingsCollection.updateOne(
          { _id: "global" },
          {
            $setOnInsert: {
              ...DEFAULT_SETTINGS,
              createdAt: new Date(),
            },
          },
          { upsert: true }
        );

        settings = await settingsCollection.findOne({
          _id: "global",
        });
      }

      return response(
        res,
        200,
        true,
        "Platform settings loaded successfully.",
        safeSettings(settings)
      );
    }

    const body = parseBody(req);
    const { errors, updates } = validateSettings(body);

    if (errors.length > 0) {
      return response(
        res,
        400,
        false,
        "Please correct the settings information.",
        { errors }
      );
    }

    const now = new Date();

    const actorId = String(
      req.user._id || req.user.id || ""
    );

    const actorName =
      req.user.name ||
      req.user.fullName ||
      req.user.email ||
      "Super Admin";

    await settingsCollection.updateOne(
      { _id: "global" },
      {
        $set: {
          ...updates,
          updatedAt: now,
          updatedBy: actorName,
        },
        $setOnInsert: {
          ...DEFAULT_SETTINGS,
          createdAt: now,
        },
      },
      { upsert: true }
    );

    const updatedSettings = await settingsCollection.findOne({
      _id: "global",
    });

    // Record the settings change in the audit log.
    try {
      await db.collection("audit_logs").insertOne({
        companyId: null,
        userId: actorId || null,
        actorName,
        actorEmail: req.user.email || null,
        actorRole: "super_admin",
        action: "platform.settings.updated",
        module: "settings",
        description: "Global platform settings were updated.",
        targetType: "platform_settings",
        targetId: "global",
        ipAddress:
          req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
          req.socket?.remoteAddress ||
          null,
        userAgent: req.headers["user-agent"] || null,
        metadata: {
          changedKeys: Object.keys(updates),
        },
        createdAt: now,
      });
    } catch (auditError) {
      console.error(
        "Settings audit log error:",
        auditError.message
      );
    }

    return response(
      res,
      200,
      true,
      "Platform settings updated successfully.",
      safeSettings(updatedSettings)
    );
  } catch (error) {
    console.error("Super Admin settings API error:", error);

    if (
      error.message === "Invalid JSON request body."
    ) {
      return response(res, 400, false, error.message);
    }

    return response(
      res,
      500,
      false,
      "Unable to process platform settings."
    );
  }
}
