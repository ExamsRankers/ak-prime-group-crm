import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

function sendResponse(res, status, success, message, data = null) {
  return res.status(status).json({
    success,
    message,
    ...(data !== null ? { data } : {}),
  });
}

function parseDate(value, endOfDay = false) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  if (endOfDay) {
    date.setHours(23, 59, 59, 999);
  } else {
    date.setHours(0, 0, 0, 0);
  }

  return date;
}

function getDateRange(req) {
  const now = new Date();

  const to = req.query.to
    ? parseDate(req.query.to, true)
    : now;

  const from = req.query.from
    ? parseDate(req.query.from)
    : new Date(
        now.getFullYear(),
        now.getMonth() - 11,
        1
      );

  if (!from || !to) {
    throw new Error("Invalid report date range.");
  }

  if (from > to) {
    throw new Error("Start date cannot be after end date.");
  }

  const maxRange = 5 * 366 * 24 * 60 * 60 * 1000;

  if (to.getTime() - from.getTime() > maxRange) {
    throw new Error("Report date range cannot exceed 5 years.");
  }

  return { from, to };
}

function dateFilter(field, from, to) {
  return {
    [field]: {
      $gte: from,
      $lte: to,
    },
  };
}

async function countByStatus(collection, dateQuery = {}) {
  return collection.aggregate([
    { $match: dateQuery },
    {
      $group: {
        _id: "$status",
        count: { $sum: 1 },
      },
    },
  ]).toArray();
}

function normalizeStatusCounts(rows) {
  const result = {};

  for (const row of rows) {
    result[row._id || "unknown"] = row.count;
  }

  return result;
}

async function getMonthlyGrowth(
  collection,
  dateField,
  from,
  to
) {
  return collection.aggregate([
    {
      $match: dateFilter(dateField, from, to),
    },
    {
      $group: {
        _id: {
          year: { $year: `$${dateField}` },
          month: { $month: `$${dateField}` },
        },
        count: { $sum: 1 },
      },
    },
    {
      $sort: {
        "_id.year": 1,
        "_id.month": 1,
      },
    },
    {
      $project: {
        _id: 0,
        year: "$_id.year",
        month: "$_id.month",
        count: 1,
      },
    },
  ]).toArray();
}

async function getRevenueReport(payments, from, to) {
  const dateExpression = {
    $ifNull: ["$paidAt", "$createdAt"],
  };

  const match = {
    status: "paid",
    $expr: {
      $and: [
        { $gte: [dateExpression, from] },
        { $lte: [dateExpression, to] },
      ],
    },
  };

  const [totals, monthly] = await Promise.all([
    payments.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$currency",
          total: { $sum: "$amount" },
          transactions: { $sum: 1 },
        },
      },
      {
        $sort: { total: -1 },
      },
    ]).toArray(),

    payments.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            year: {
              $year: {
                date: dateExpression,
                timezone: "Asia/Kolkata",
              },
            },
            month: {
              $month: {
                date: dateExpression,
                timezone: "Asia/Kolkata",
              },
            },
            currency: { $ifNull: ["$currency", "INR"] },
          },
          total: { $sum: "$amount" },
          transactions: { $sum: 1 },
        },
      },
      {
        $sort: {
          "_id.year": 1,
          "_id.month": 1,
        },
      },
      {
        $project: {
          _id: 0,
          year: "$_id.year",
          month: "$_id.month",
          currency: "$_id.currency",
          total: 1,
          transactions: 1,
        },
      },
    ]).toArray(),
  ]);

  return {
    totals: totals.map((item) => ({
      currency: item._id || "INR",
      total: item.total,
      transactions: item.transactions,
    })),
    monthly,
  };
}

async function getTopPlans(subscriptions, from, to) {
  return subscriptions.aggregate([
    {
      $match: dateFilter("createdAt", from, to),
    },
    {
      $group: {
        _id: "$planId",
        subscriptions: { $sum: 1 },
        revenueValue: { $sum: "$amount" },
      },
    },
    {
      $sort: {
        subscriptions: -1,
      },
    },
    {
      $limit: 10,
    },
    {
      $lookup: {
        from: "plans",
        let: { planId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $eq: ["$_id", "$$planId"],
              },
            },
          },
          {
            $project: {
              name: 1,
              code: 1,
            },
          },
        ],
        as: "plan",
      },
    },
    {
      $unwind: {
        path: "$plan",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $project: {
        _id: 0,
        planId: "$_id",
        planName: {
          $ifNull: ["$plan.name", "Unknown Plan"],
        },
        planCode: "$plan.code",
        subscriptions: 1,
        revenueValue: 1,
      },
    },
  ]).toArray();
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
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

    const { from, to } = getDateRange(req);

    const db = await connectDB();

    const companies = db.collection("companies");
    const users = db.collection("users");
    const registrations = db.collection("company_registrations");
    const subscriptions = db.collection("subscriptions");
    const payments = db.collection("payments");

    const companyDateQuery = dateFilter("createdAt", from, to);
    const userDateQuery = dateFilter("createdAt", from, to);
    const registrationDateQuery = dateFilter("createdAt", from, to);
    const subscriptionDateQuery = dateFilter("createdAt", from, to);

    const [
      totalCompanies,
      totalUsers,
      totalRegistrations,
      totalSubscriptions,
      companyStatuses,
      userStatuses,
      registrationStatuses,
      subscriptionStatuses,
      monthlyCompanies,
      monthlyUsers,
      monthlyRegistrations,
      monthlySubscriptions,
      revenue,
      topPlans,
      totalPayments,
      activeCompanies,
      activeUsers,
      activeSubscriptions,
    ] = await Promise.all([
      companies.countDocuments(companyDateQuery),

      users.countDocuments(userDateQuery),

      registrations.countDocuments(registrationDateQuery),

      subscriptions.countDocuments(subscriptionDateQuery),

      countByStatus(companies, companyDateQuery),

      countByStatus(users, userDateQuery),

      countByStatus(registrations, registrationDateQuery),

      countByStatus(subscriptions, subscriptionDateQuery),

      getMonthlyGrowth(companies, "createdAt", from, to),

      getMonthlyGrowth(users, "createdAt", from, to),

      getMonthlyGrowth(registrations, "createdAt", from, to),

      getMonthlyGrowth(subscriptions, "createdAt", from, to),

      getRevenueReport(payments, from, to),

      getTopPlans(subscriptions, from, to),

      payments.countDocuments(
        dateFilter("createdAt", from, to)
      ),

      companies.countDocuments({ status: "active" }),

      users.countDocuments({ status: "active" }),

      subscriptions.countDocuments({
        status: { $in: ["active", "trialing"] },
      }),
    ]);

    const summary = {
      newCompanies: totalCompanies,
      newUsers: totalUsers,
      newRegistrations: totalRegistrations,
      newSubscriptions: totalSubscriptions,

      activeCompanies,
      activeUsers,
      activeSubscriptions,

      paymentRecords: totalPayments,

      paidTransactions: revenue.totals.reduce(
        (sum, item) => sum + item.transactions,
        0
      ),
    };

    return sendResponse(
      res,
      200,
      true,
      "Super Admin reports generated successfully.",
      {
        period: {
          from: from.toISOString(),
          to: to.toISOString(),
        },

        summary,

        statuses: {
          companies: normalizeStatusCounts(companyStatuses),
          users: normalizeStatusCounts(userStatuses),
          registrations: normalizeStatusCounts(registrationStatuses),
          subscriptions: normalizeStatusCounts(subscriptionStatuses),
        },

        growth: {
          companies: monthlyCompanies,
          users: monthlyUsers,
          registrations: monthlyRegistrations,
          subscriptions: monthlySubscriptions,
        },

        revenue,

        topPlans,

        generatedAt: new Date().toISOString(),
      }
    );
  } catch (error) {
    console.error("Super Admin reports API error:", error);

    if (
      error.message === "Invalid report date range." ||
      error.message === "Start date cannot be after end date." ||
      error.message === "Report date range cannot exceed 5 years."
    ) {
      return sendResponse(
        res,
        400,
        false,
        error.message
      );
    }

    return sendResponse(
      res,
      500,
      false,
      "Unable to generate reports."
    );
  }
}
