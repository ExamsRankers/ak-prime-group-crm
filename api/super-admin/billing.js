import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

const SUBSCRIPTIONS = "subscriptions";
const PAYMENTS = "payments";
const COMPANIES = "companies";
const PLANS = "plans";

const SUBSCRIPTION_STATUSES = [
  "active",
  "trialing",
  "past_due",
  "cancelled",
  "expired"
];

const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "refunded"
];

function sendResponse(res, status, success, message, data = null) {
  return res.status(status).json({
    success,
    message,
    ...(data !== null ? { data } : {})
  });
}

function parseBody(body) {
  if (!body) return {};

  if (typeof body === "object") return body;

  if (typeof body === "string") {
    return JSON.parse(body);
  }

  return {};
}

function validObjectId(value) {
  return typeof value === "string" && ObjectId.isValid(value);
}

function toObjectId(value) {
  return new ObjectId(value);
}

function safeSubscription(subscription, company, plan) {
  return {
    id: subscription._id.toString(),
    companyId: subscription.companyId?.toString() || null,
    companyName: company?.name || "Unknown Company",
    planId: subscription.planId?.toString() || null,
    planName: plan?.name || "Unknown Plan",
    planCode: plan?.code || null,
    billingCycle: subscription.billingCycle || "monthly",
    amount: Number(subscription.amount || 0),
    currency: subscription.currency || "INR",
    status: subscription.status || "pending",
    startAt: subscription.startAt || null,
    endAt: subscription.endAt || null,
    trialEndAt: subscription.trialEndAt || null,
    createdAt: subscription.createdAt || null,
    updatedAt: subscription.updatedAt || null
  };
}

function safePayment(payment, company, subscription) {
  return {
    id: payment._id.toString(),
    companyId: payment.companyId?.toString() || null,
    companyName: company?.name || "Unknown Company",
    subscriptionId: payment.subscriptionId?.toString() || null,
    amount: Number(payment.amount || 0),
    currency: payment.currency || "INR",
    status: payment.status || "pending",
    paymentMethod: payment.paymentMethod || "manual",
    transactionId: payment.transactionId || null,
    description: payment.description || "",
    paidAt: payment.paidAt || null,
    createdAt: payment.createdAt || null,
    subscriptionStatus: subscription?.status || null
  };
}

function getPagination(query) {
  const page = Math.max(1, Number.parseInt(query.page || "1", 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(query.limit || "20", 10) || 20)
  );

  return {
    page,
    limit,
    skip: (page - 1) * limit
  };
}

function calculateEndDate(startDate, billingCycle) {
  const endDate = new Date(startDate);

  if (billingCycle === "yearly") {
    endDate.setFullYear(endDate.getFullYear() + 1);
  } else {
    endDate.setMonth(endDate.getMonth() + 1);
  }

  return endDate;
}

function getIdFilter(value) {
  if (!validObjectId(value)) return null;

  const id = toObjectId(value);

  return {
    $in: [id, value]
  };
}

async function ensureIndexes(db) {
  await Promise.all([
    db.collection(SUBSCRIPTIONS).createIndex({
      companyId: 1,
      status: 1
    }),

    db.collection(SUBSCRIPTIONS).createIndex({
      endAt: 1
    }),

    db.collection(SUBSCRIPTIONS).createIndex({
      createdAt: -1
    }),

    db.collection(PAYMENTS).createIndex({
      companyId: 1,
      createdAt: -1
    }),

    db.collection(PAYMENTS).createIndex({
      subscriptionId: 1
    }),

    db.collection(PAYMENTS).createIndex({
      status: 1,
      createdAt: -1
    })
  ]);
}

async function getSummary(db) {
  const subscriptions = db.collection(SUBSCRIPTIONS);
  const payments = db.collection(PAYMENTS);

  const [
    totalSubscriptions,
    activeSubscriptions,
    trialSubscriptions,
    pastDueSubscriptions,
    cancelledSubscriptions,
    totalPayments,
    paidPayments,
    pendingPayments,
    revenueResult
  ] = await Promise.all([
    subscriptions.countDocuments({}),
    subscriptions.countDocuments({ status: "active" }),
    subscriptions.countDocuments({ status: "trialing" }),
    subscriptions.countDocuments({ status: "past_due" }),
    subscriptions.countDocuments({ status: "cancelled" }),

    payments.countDocuments({}),
    payments.countDocuments({ status: "paid" }),
    payments.countDocuments({ status: "pending" }),

    payments.aggregate([
      { $match: { status: "paid" } },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" }
        }
      }
    ]).toArray()
  ]);

  return {
    totalSubscriptions,
    activeSubscriptions,
    trialSubscriptions,
    pastDueSubscriptions,
    cancelledSubscriptions,
    totalPayments,
    paidPayments,
    pendingPayments,
    totalRevenue: Number(revenueResult[0]?.total || 0),
    currency: "INR"
  };
}

async function getCompanyAndPlanMaps(db, subscriptions) {
  const companyIds = [
    ...new Set(
      subscriptions
        .map(item => item.companyId?.toString())
        .filter(Boolean)
    )
  ];

  const planIds = [
    ...new Set(
      subscriptions
        .map(item => item.planId?.toString())
        .filter(Boolean)
    )
  ];

  const companyObjectIds = companyIds
    .filter(validObjectId)
    .map(toObjectId);

  const planObjectIds = planIds
    .filter(validObjectId)
    .map(toObjectId);

  const [companies, plans] = await Promise.all([
    companyObjectIds.length
      ? db.collection(COMPANIES).find({
          _id: { $in: companyObjectIds }
        }).project({
          name: 1,
          companyName: 1
        }).toArray()
      : [],

    planObjectIds.length
      ? db.collection(PLANS).find({
          _id: { $in: planObjectIds }
        }).project({
          name: 1,
          code: 1
        }).toArray()
      : []
  ]);

  return {
    companyMap: new Map(
      companies.map(item => [
        item._id.toString(),
        item
      ])
    ),

    planMap: new Map(
      plans.map(item => [
        item._id.toString(),
        item
      ])
    )
  };
}

async function getSubscriptions(db, query) {
  const { page, limit, skip } = getPagination(query);

  const filter = {};

  if (query.status && query.status !== "all") {
    if (!SUBSCRIPTION_STATUSES.includes(query.status)) {
      throw new Error("Invalid subscription status.");
    }

    filter.status = query.status;
  }

  if (query.companyId) {
    const companyFilter = getIdFilter(query.companyId);

    if (!companyFilter) {
      throw new Error("Invalid company ID.");
    }

    filter.companyId = companyFilter;
  }

  const [items, total] = await Promise.all([
    db.collection(SUBSCRIPTIONS)
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),

    db.collection(SUBSCRIPTIONS).countDocuments(filter)
  ]);

  const { companyMap, planMap } =
    await getCompanyAndPlanMaps(db, items);

  const results = items.map(item => {
    const company = companyMap.get(
      item.companyId?.toString()
    );

    const plan = planMap.get(
      item.planId?.toString()
    );

    return safeSubscription(item, company, plan);
  });

  return {
    subscriptions: results,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

async function getPayments(db, query) {
  const { page, limit, skip } = getPagination(query);

  const filter = {};

  if (query.status && query.status !== "all") {
    if (!PAYMENT_STATUSES.includes(query.status)) {
      throw new Error("Invalid payment status.");
    }

    filter.status = query.status;
  }

  if (query.companyId) {
    const companyFilter = getIdFilter(query.companyId);

    if (!companyFilter) {
      throw new Error("Invalid company ID.");
    }

    filter.companyId = companyFilter;
  }

  const [items, total] = await Promise.all([
    db.collection(PAYMENTS)
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),

    db.collection(PAYMENTS).countDocuments(filter)
  ]);

  const companyIds = [
    ...new Set(
      items.map(item => item.companyId?.toString()).filter(Boolean)
    )
  ];

  const subscriptionIds = [
    ...new Set(
      items.map(item => item.subscriptionId?.toString()).filter(Boolean)
    )
  ];

  const [companies, subscriptions] = await Promise.all([
    companyIds.length
      ? db.collection(COMPANIES).find({
          _id: {
            $in: companyIds.filter(validObjectId).map(toObjectId)
          }
        }).project({
          name: 1,
          companyName: 1
        }).toArray()
      : [],

    subscriptionIds.length
      ? db.collection(SUBSCRIPTIONS).find({
          _id: {
            $in: subscriptionIds.filter(validObjectId).map(toObjectId)
          }
        }).project({
          status: 1
        }).toArray()
      : []
  ]);

  const companyMap = new Map(
    companies.map(item => [item._id.toString(), item])
  );

  const subscriptionMap = new Map(
    subscriptions.map(item => [item._id.toString(), item])
  );

  return {
    payments: items.map(item => safePayment(
      item,
      companyMap.get(item.companyId?.toString()),
      subscriptionMap.get(item.subscriptionId?.toString())
    )),

    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

async function createSubscription(db, body, user) {
  const { companyId, planId, billingCycle } = body;

  if (!validObjectId(companyId) || !validObjectId(planId)) {
    return {
      error: "Valid companyId and planId are required."
    };
  }

  if (!["monthly", "yearly"].includes(billingCycle)) {
    return {
      error: "Billing cycle must be monthly or yearly."
    };
  }

  const [company, plan] = await Promise.all([
    db.collection(COMPANIES).findOne({
      _id: toObjectId(companyId)
    }),

    db.collection(PLANS).findOne({
      _id: toObjectId(planId)
    })
  ]);

  if (!company) {
    return { error: "Company not found." };
  }

  if (company.status !== "active") {
    return {
      error: "Only active companies can receive a subscription."
    };
  }

  if (!plan) {
    return { error: "Plan not found." };
  }

  if (!plan.isActive) {
    return {
      error: "This plan is inactive and cannot be assigned to a new subscription."
    };
  }

  const startAt = body.startAt
    ? new Date(body.startAt)
    : new Date();

  if (Number.isNaN(startAt.getTime())) {
    return { error: "Invalid subscription start date." };
  }

  const endAt = body.endAt
    ? new Date(body.endAt)
    : calculateEndDate(startAt, billingCycle);

  if (Number.isNaN(endAt.getTime()) || endAt <= startAt) {
    return {
      error: "Subscription end date must be later than start date."
    };
  }

  const amount = body.amount === undefined
    ? Number(
        billingCycle === "yearly"
          ? plan.yearlyPrice
          : plan.monthlyPrice
      )
    : Number(body.amount);

  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 100000000
  ) {
    return { error: "Invalid subscription amount." };
  }

  const existing = await db.collection(SUBSCRIPTIONS).findOne({
    companyId: toObjectId(companyId),
    status: { $in: ["active", "trialing", "past_due"] }
  });

  if (existing && body.allowMultiple !== true) {
    return {
      error: "This company already has an active or pending subscription."
    };
  }

  const now = new Date();

  const subscription = {
    companyId: toObjectId(companyId),
    planId: toObjectId(planId),
    billingCycle,
    amount,
    currency: "INR",
    status: body.status || "active",
    startAt,
    endAt,
    createdAt: now,
    updatedAt: now,
    createdBy: user._id
  };

  if (!SUBSCRIPTION_STATUSES.includes(subscription.status)) {
    return { error: "Invalid subscription status." };
  }

  const result = await db.collection(SUBSCRIPTIONS).insertOne(subscription);

  return {
    subscriptionId: result.insertedId.toString(),
    companyName: company.name || company.companyName || "Company",
    planName: plan.name,
    status: subscription.status,
    amount: subscription.amount,
    billingCycle: subscription.billingCycle,
    startAt,
    endAt
  };
}

async function recordPayment(db, body, user) {
  if (!validObjectId(body.subscriptionId)) {
    return { error: "A valid subscriptionId is required." };
  }

  const subscription = await db.collection(SUBSCRIPTIONS).findOne({
    _id: toObjectId(body.subscriptionId)
  });

  if (!subscription) {
    return { error: "Subscription not found." };
  }

  const amount = Number(body.amount);

  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 100000000
  ) {
    return { error: "Enter a valid payment amount." };
  }

  const status = body.status || "paid";

  if (!PAYMENT_STATUSES.includes(status)) {
    return { error: "Invalid payment status." };
  }

  const transactionId = String(body.transactionId || "").trim();

  if (transactionId.length > 150) {
    return { error: "Transaction ID is too long." };
  }

  const payment = {
    companyId: subscription.companyId,
    subscriptionId: subscription._id,
    amount,
    currency: "INR",
    status,
    paymentMethod: String(body.paymentMethod || "manual").slice(0, 50),
    transactionId: transactionId || null,
    description: String(body.description || "").slice(0, 300),
    paidAt: status === "paid" ? new Date() : null,
    createdAt: new Date(),
    createdBy: user._id
  };

  const result = await db.collection(PAYMENTS).insertOne(payment);

  return {
    paymentId: result.insertedId.toString(),
    subscriptionId: subscription._id.toString(),
    amount,
    status,
    transactionId: payment.transactionId
  };
}

async function updateSubscription(db, body, user) {
  const { subscriptionId, status } = body;

  if (!validObjectId(subscriptionId)) {
    return { error: "Valid subscriptionId is required." };
  }

  if (!SUBSCRIPTION_STATUSES.includes(status)) {
    return { error: "Invalid subscription status." };
  }

  const result = await db.collection(SUBSCRIPTIONS).updateOne(
    { _id: toObjectId(subscriptionId) },
    {
      $set: {
        status,
        updatedAt: new Date(),
        updatedBy: user._id
      }
    }
  );

  if (!result.matchedCount) {
    return { error: "Subscription not found." };
  }

  return {
    subscriptionId,
    status,
    updated: true
  };
}

export default async function handler(req, res) {
  try {
    const user = await authenticateRequest(req);

    if (!user) {
      return sendResponse(
        res,
        401,
        false,
        "Authentication required."
      );
    }

    if (user.role !== "super_admin") {
      return sendResponse(
        res,
        403,
        false,
        "Super Admin access required."
      );
    }

    const db = await connectDB();

    await ensureIndexes(db);

    if (req.method === "GET") {
      const tab = String(req.query?.tab || "subscriptions");

      if (!["subscriptions", "payments"].includes(tab)) {
        return sendResponse(
          res,
          400,
          false,
          "Invalid billing tab."
        );
      }

      const [summary, records] = await Promise.all([
        getSummary(db),

        tab === "payments"
          ? getPayments(db, req.query || {})
          : getSubscriptions(db, req.query || {})
      ]);

      return sendResponse(
        res,
        200,
        true,
        "Billing records fetched successfully.",
        {
          summary,
          ...records
        }
      );
    }

    if (req.method === "POST") {
      let body;

      try {
        body = parseBody(req.body);
      } catch {
        return sendResponse(
          res,
          400,
          false,
          "Invalid JSON request body."
        );
      }

      const action = body.action || "create_subscription";

      if (action === "create_subscription") {
        const result = await createSubscription(db, body, user);

        if (result.error) {
          return sendResponse(res, 400, false, result.error);
        }

        return sendResponse(
          res,
          201,
          true,
          "Subscription created successfully.",
          result
        );
      }

      if (action === "record_payment") {
        const result = await recordPayment(db, body, user);

        if (result.error) {
          return sendResponse(res, 400, false, result.error);
        }

        return sendResponse(
          res,
          201,
          true,
          "Payment record created successfully.",
          result
        );
      }

      return sendResponse(
        res,
        400,
        false,
        "Unsupported billing action."
      );
    }

    if (req.method === "PATCH") {
      let body;

      try {
        body = parseBody(req.body);
      } catch {
        return sendResponse(
          res,
          400,
          false,
          "Invalid JSON request body."
        );
      }

      const result = await updateSubscription(db, body, user);

      if (result.error) {
        return sendResponse(res, 400, false, result.error);
      }

      return sendResponse(
        res,
        200,
        true,
        "Subscription status updated successfully.",
        result
      );
    }

    res.setHeader("Allow", "GET, POST, PATCH");

    return sendResponse(
      res,
      405,
      false,
      "Method not allowed."
    );

  } catch (error) {
    console.error("Super Admin Billing API Error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to process billing request."
    );
  }
}
