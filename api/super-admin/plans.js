import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

const PLAN_COLLECTION = "plans";

const ALLOWED_UPDATE_FIELDS = [
  "name",
  "description",
  "monthlyPrice",
  "yearlyPrice",
  "maxUsers",
  "dailyCallLimit",
  "monthlyCallLimit",
  "trialDays",
  "features",
  "isActive",
  "sortOrder"
];

function sendResponse(res, status, success, message, data = null) {
  return res.status(status).json({
    success,
    message,
    ...(data !== null ? { data } : {})
  });
}

function isValidNumber(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

function cleanText(value, maxLength = 300) {
  return typeof value === "string"
    ? value.trim().slice(0, maxLength)
    : "";
}

function validateFeatures(features) {
  return (
    Array.isArray(features) &&
    features.length <= 30 &&
    features.every(
      feature =>
        typeof feature === "string" &&
        feature.trim().length > 0 &&
        feature.trim().length <= 150
    )
  );
}

function safePlan(plan) {
  return {
    id: plan._id.toString(),
    code: plan.code,
    name: plan.name,
    description: plan.description || "",
    currency: plan.currency || "INR",
    monthlyPrice: plan.monthlyPrice,
    yearlyPrice: plan.yearlyPrice,
    maxUsers: plan.maxUsers,
    dailyCallLimit: plan.dailyCallLimit,
    monthlyCallLimit: plan.monthlyCallLimit,
    trialDays: plan.trialDays,
    features: plan.features || [],
    isActive: plan.isActive,
    sortOrder: plan.sortOrder || 0,
    createdAt: plan.createdAt || null,
    updatedAt: plan.updatedAt || null
  };
}

function validatePlanInput(body, requireCode = true) {
  const errors = [];

  const code = String(body.code || "")
    .trim()
    .toLowerCase();

  const name = cleanText(body.name, 80);
  const description = cleanText(body.description, 300);

  if (requireCode || body.code !== undefined) {
    if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(code)) {
      errors.push(
        "Plan code must be 2-40 characters using lowercase letters, numbers, hyphens or underscores."
      );
    }
  }

  if (requireCode || body.name !== undefined) {
    if (name.length < 2) {
      errors.push("Plan name must contain at least 2 characters.");
    }
  }

  if (
    body.monthlyPrice !== undefined &&
    !isValidNumber(body.monthlyPrice, 0, 100000000)
  ) {
    errors.push("Monthly price must be a valid non-negative number.");
  }

  if (
    body.yearlyPrice !== undefined &&
    !isValidNumber(body.yearlyPrice, 0, 100000000)
  ) {
    errors.push("Yearly price must be a valid non-negative number.");
  }

  if (
    body.maxUsers !== undefined &&
    !isValidNumber(body.maxUsers, 1, 1000000)
  ) {
    errors.push("Maximum users must be at least 1.");
  }

  if (
    body.dailyCallLimit !== undefined &&
    !isValidNumber(body.dailyCallLimit, 0, 10000000)
  ) {
    errors.push("Daily call limit is invalid.");
  }

  if (
    body.monthlyCallLimit !== undefined &&
    !isValidNumber(body.monthlyCallLimit, 0, 100000000)
  ) {
    errors.push("Monthly call limit is invalid.");
  }

  if (
    body.trialDays !== undefined &&
    !isValidNumber(body.trialDays, 0, 365)
  ) {
    errors.push("Trial days must be between 0 and 365.");
  }

  if (
    body.sortOrder !== undefined &&
    !isValidNumber(body.sortOrder, 0, 100000)
  ) {
    errors.push("Sort order must be a non-negative number.");
  }

  if (
    body.features !== undefined &&
    !validateFeatures(body.features)
  ) {
    errors.push("Features must be an array of up to 30 valid text items.");
  }

  if (
    body.isActive !== undefined &&
    typeof body.isActive !== "boolean"
  ) {
    errors.push("isActive must be true or false.");
  }

  if (
    body.description !== undefined &&
    typeof body.description !== "string"
  ) {
    errors.push("Description must be text.");
  }

  return {
    valid: errors.length === 0,
    errors,
    values: {
      code,
      name,
      description
    }
  };
}

function parseBody(body) {
  if (typeof body === "string") {
    return JSON.parse(body);
  }

  return body || {};
}

export default async function handler(req, res) {
  try {
    await authenticateRequest(req);

    if (!req.user || req.user.role !== "super_admin") {
      return sendResponse(
        res,
        403,
        false,
        "Super Admin permission required."
      );
    }

    const db = await connectDB();
    const plans = db.collection(PLAN_COLLECTION);

    await plans.createIndex(
      { code: 1 },
      { unique: true, name: "unique_plan_code" }
    );

    await plans.createIndex(
      { isActive: 1, sortOrder: 1 },
      { name: "plan_active_sort_order" }
    );

    // GET: List subscription plans.
    if (req.method === "GET") {
      const status = String(req.query?.status || "all");
      const search = String(req.query?.search || "").trim();

      if (!["all", "active", "inactive"].includes(status)) {
        return sendResponse(
          res,
          400,
          false,
          "Invalid plan status filter."
        );
      }

      const filter = {};

      if (status === "active") {
        filter.isActive = true;
      } else if (status === "inactive") {
        filter.isActive = false;
      }

      if (search) {
        const escaped = search.replace(
          /[.*+?^${}()|[\]\\]/g,
          "\\$&"
        );

        filter.$or = [
          { name: { $regex: escaped, $options: "i" } },
          { code: { $regex: escaped, $options: "i" } },
          { description: { $regex: escaped, $options: "i" } }
        ];
      }

      const [
        planItems,
        total,
        active,
        inactive
      ] = await Promise.all([
        plans.find(filter)
          .sort({ sortOrder: 1, createdAt: -1 })
          .toArray(),

        plans.countDocuments(filter),
        plans.countDocuments({ isActive: true }),
        plans.countDocuments({ isActive: false })
      ]);

      return sendResponse(
        res,
        200,
        true,
        "Subscription plans loaded successfully.",
        {
          plans: planItems.map(safePlan),
          summary: {
            total,
            active,
            inactive
          }
        }
      );
    }

    // POST: Create a new subscription plan.
    if (req.method === "POST") {
      const body = parseBody(req.body);
      const validation = validatePlanInput(body, true);

      if (!validation.valid) {
        return sendResponse(
          res,
          400,
          false,
          "Please correct the plan details.",
          { errors: validation.errors }
        );
      }

      const {
        code,
        name,
        description
      } = validation.values;

      const existing = await plans.findOne({ code });

      if (existing) {
        return sendResponse(
          res,
          409,
          false,
          "A plan with this code already exists."
        );
      }

      const now = new Date();

      const newPlan = {
        code,
        name,
        description,
        currency: "INR",

        monthlyPrice: body.monthlyPrice ?? 0,
        yearlyPrice: body.yearlyPrice ?? 0,

        maxUsers: body.maxUsers ?? 1,
        dailyCallLimit: body.dailyCallLimit ?? 0,
        monthlyCallLimit: body.monthlyCallLimit ?? 0,

        trialDays: body.trialDays ?? 0,
        features: body.features ?? [],

        isActive: body.isActive ?? true,
        sortOrder: body.sortOrder ?? 0,

        createdAt: now,
        updatedAt: now,
        createdBy: req.user._id || req.user.id || null,
        updatedBy: req.user._id || req.user.id || null
      };

      const result = await plans.insertOne(newPlan);

      const created = await plans.findOne({
        _id: result.insertedId
      });

      return sendResponse(
        res,
        201,
        true,
        "Subscription plan created successfully.",
        {
          plan: safePlan(created)
        }
      );
    }

    // PATCH: Update an existing subscription plan.
    if (req.method === "PATCH") {
      const body = parseBody(req.body);

      const planId = String(body.planId || "").trim();

      if (!ObjectId.isValid(planId)) {
        return sendResponse(
          res,
          400,
          false,
          "A valid plan ID is required."
        );
      }

      const update = {};

      for (const field of ALLOWED_UPDATE_FIELDS) {
        if (body[field] !== undefined) {
          update[field] = body[field];
        }
      }

      if (Object.keys(update).length === 0) {
        return sendResponse(
          res,
          400,
          false,
          "No valid fields provided for update."
        );
      }

      const validation = validatePlanInput(update, false);

      if (!validation.valid) {
        return sendResponse(
          res,
          400,
          false,
          "Please correct the plan details.",
          { errors: validation.errors }
        );
      }

      if (update.name !== undefined) {
        update.name = cleanText(update.name, 80);

        if (update.name.length < 2) {
          return sendResponse(
            res,
            400,
            false,
            "Plan name must contain at least 2 characters."
          );
        }
      }

      if (update.description !== undefined) {
        update.description = cleanText(update.description, 300);
      }

      if (update.features !== undefined) {
        update.features = update.features.map(feature => feature.trim());
      }

      const planObjectId = new ObjectId(planId);

      const existing = await plans.findOne({
        _id: planObjectId
      });

      if (!existing) {
        return sendResponse(
          res,
          404,
          false,
          "Subscription plan not found."
        );
      }

      update.updatedAt = new Date();
      update.updatedBy = req.user._id || req.user.id || null;

      const result = await plans.updateOne(
        { _id: planObjectId },
        { $set: update }
      );

      if (result.matchedCount !== 1) {
        return sendResponse(
          res,
          404,
          false,
          "Subscription plan not found."
        );
      }

      const updatedPlan = await plans.findOne({
        _id: planObjectId
      });

      return sendResponse(
        res,
        200,
        true,
        "Subscription plan updated successfully.",
        {
          plan: safePlan(updatedPlan)
        }
      );
    }

    // DELETE: Soft-deactivate a plan instead of permanently deleting it.
    if (req.method === "DELETE") {
      const body = parseBody(req.body);
      const planId = String(
        body.planId || req.query?.planId || ""
      ).trim();

      if (!ObjectId.isValid(planId)) {
        return sendResponse(
          res,
          400,
          false,
          "A valid plan ID is required."
        );
      }

      const planObjectId = new ObjectId(planId);

      const existing = await plans.findOne({
        _id: planObjectId
      });

      if (!existing) {
        return sendResponse(
          res,
          404,
          false,
          "Subscription plan not found."
        );
      }

      if (!existing.isActive) {
        return sendResponse(
          res,
          409,
          false,
          "This plan is already inactive."
        );
      }

      await plans.updateOne(
        {
          _id: planObjectId,
          isActive: true
        },
        {
          $set: {
            isActive: false,
            deactivatedAt: new Date(),
            updatedAt: new Date(),
            updatedBy: req.user._id || req.user.id || null
          }
        }
      );

      return sendResponse(
        res,
        200,
        true,
        "Plan deactivated successfully. Existing subscriptions are not deleted.",
        {
          planId,
          isActive: false
        }
      );
    }

    res.setHeader("Allow", "GET, POST, PATCH, DELETE");

    return sendResponse(
      res,
      405,
      false,
      "Method not allowed."
    );

  } catch (error) {
    if (error?.code === 11000) {
      return sendResponse(
        res,
        409,
        false,
        "A plan with this code already exists."
      );
    }

    console.error("Super Admin plans API error:", error.message);

    return sendResponse(
      res,
      500,
      false,
      "Unable to process subscription plan request."
    );
  }
}
