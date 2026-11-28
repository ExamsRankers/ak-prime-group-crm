import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

function sendResponse(res, status, success, message, data = null) {
  return res.status(status).json({
    success,
    message,
    ...(data !== null ? { data } : {})
  });
}

function parseDate(value, fallback) {
  if (!value) return fallback;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

function getDateRange(query) {
  const now = new Date();

  const defaultStart = new Date(now);
  defaultStart.setDate(defaultStart.getDate() - 30);
  defaultStart.setHours(0, 0, 0, 0);

  const startDate = parseDate(query.startDate, defaultStart);
  const endDate = parseDate(query.endDate, now);

  if (!startDate || !endDate || startDate > endDate) {
    return null;
  }

  return {
    startDate,
    endDate
  };
}

function dateMatch(field, startDate, endDate) {
  return {
    [field]: {
      $gte: startDate,
      $lte: endDate
    }
  };
}

async function countByStatus(collection, statuses) {
  const result = await collection.aggregate([
    {
      $group: {
        _id: `$${statuses}`,
        count: { $sum: 1 }
      }
    }
  ]).toArray();

  return Object.fromEntries(
    result.map(item => [
      item._id || "unknown",
      item.count
    ])
  );
}

async function getCompanyReport(db, startDate, endDate) {
  const companies = db.collection("companies");

  const [
    total,
    active,
    pendingActivation,
    suspended,
    newlyCreated,
    statusBreakdown
  ] = await Promise.all([
    companies.countDocuments({}),
    companies.countDocuments({ status: "active" }),
    companies.countDocuments({ status: "pending_activation" }),
    companies.countDocuments({ status: "suspended" }),
    companies.countDocuments(
      dateMatch("createdAt", startDate, endDate)
    ),
    countByStatus(companies, "status")
  ]);

  return {
    total,
    active,
    pendingActivation,
    suspended,
    newlyCreated,
    statusBreakdown
  };
}

async function getUserReport(db, startDate, endDate) {
  const users = db.collection("users");

  const [
    total,
    active,
    invited,
    suspended,
    newUsers,
    roleBreakdown
  ] = await Promise.all([
    users.countDocuments({
      role: { $ne: "super_admin" }
    }),

    users.countDocuments({
      role: { $ne: "super_admin" },
      status: "active"
    }),

    users.countDocuments({
      role: { $ne: "super_admin" },
      status: "invited"
    }),

    users.countDocuments({
      role: { $ne: "super_admin" },
      status: "suspended"
    }),

    users.countDocuments({
      role: { $ne: "super_admin" },
      ...dateMatch("createdAt", startDate, endDate)
    }),

    users.aggregate([
      {
        $match: {
          role: { $ne: "super_admin" }
        }
      },
      {
        $group: {
          _id: "$role",
          count: { $sum: 1 }
        }
      }
    ]).toArray()
  ]);

  return {
    total,
    active,
    invited,
    suspended,
    newUsers,
    roleBreakdown: Object.fromEntries(
      roleBreakdown.map(item => [
        item._id || "unknown",
        item.count
      ])
    )
  };
}

async function getLeadReport(db, startDate, endDate) {
  const leads = db.collection("leads");

  const [
    total,
    newLeads,
    statusBreakdown,
    sourceBreakdown
  ] = await Promise.all([
    leads.countDocuments({}),

    leads.countDocuments(
      dateMatch("createdAt", startDate, endDate)
    ),

    leads.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 }
        }
      }
    ]).toArray(),

    leads.aggregate([
      {
        $group: {
          _id: "$source",
          count: { $sum: 1 }
        }
      },
      {
        $sort: {
          count: -1
        }
      },
      {
        $limit: 10
      }
    ]).toArray()
  ]);

  return {
    total,
    newLeads,
    statusBreakdown: Object.fromEntries(
      statusBreakdown.map(item => [
        item._id || "unknown",
        item.count
      ])
    ),
    sourceBreakdown: sourceBreakdown.map(item => ({
      source: item._id || "unknown",
      count: item.count
    }))
  };
}

async function getSubscriptionReport(db, startDate, endDate) {
  const subscriptions = db.collection("subscriptions");

  const [
    total,
    active,
    trialing,
    pastDue,
    cancelled,
    expired,
    newSubscriptions,
    statusBreakdown
  ] = await Promise.all([
    subscriptions.countDocuments({}),
    subscriptions.countDocuments({ status: "active" }),
    subscriptions.countDocuments({ status: "trialing" }),
    subscriptions.countDocuments({ status: "past_due" }),
    subscriptions.countDocuments({ status: "cancelled" }),
    subscriptions.countDocuments({ status: "expired" }),
    subscriptions.countDocuments(
      dateMatch("createdAt", startDate, endDate)
    ),
    countByStatus(subscriptions, "status")
  ]);

  return {
    total,
    active,
    trialing,
    pastDue,
    cancelled,
    expired,
    newSubscriptions,
    statusBreakdown
  };
}

async function getRevenueReport(db, startDate, endDate) {
  const payments = db.collection("payments");

  const [
    totalPayments,
    paidPayments,
    pendingPayments,
    failedPayments,
    refundedPayments,
    revenueResult,
    periodRevenueResult,
    monthlyRevenue
  ] = await Promise.all([
    payments.countDocuments({}),
    payments.countDocuments({ status: "paid" }),
    payments.countDocuments({ status: "pending" }),
    payments.countDocuments({ status: "failed" }),
    payments.countDocuments({ status: "refunded" }),

    payments.aggregate([
      {
        $match: {
          status: "paid"
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" }
        }
      }
    ]).toArray(),

    payments.aggregate([
      {
        $match: {
          status: "paid",
          paidAt: {
            $gte: startDate,
            $lte: endDate
          }
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" }
        }
      }
    ]).toArray(),

    payments.aggregate([
      {
        $match: {
          status: "paid",
          paidAt: {
            $gte: startDate,
            $lte: endDate
          }
        }
      },
      {
        $group: {
          _id: {
            year: {
              $year: "$paidAt"
            },
            month: {
              $month: "$paidAt"
            }
          },
          revenue: {
            $sum: "$amount"
          },
          payments: {
            $sum: 1
          }
        }
      },
      {
        $sort: {
          "_id.year": 1,
          "_id.month": 1
        }
      }
    ]).toArray()
  ]);

  return {
    totalPayments,
    paidPayments,
    pendingPayments,
    failedPayments,
    refundedPayments,
    totalRevenue: Number(revenueResult[0]?.total || 0),
    periodRevenue: Number(periodRevenueResult[0]?.total || 0),
    currency: "INR",
    monthlyRevenue: monthlyRevenue.map(item => ({
      year: item._id.year,
      month: item._id.month,
      revenue: Number(item.revenue || 0),
      payments: item.payments
    }))
  };
}

async function getTopCompanies(db, startDate, endDate) {
  const leads = db.collection("leads");
  const companies = db.collection("companies");

  const result = await leads.aggregate([
    {
      $match: dateMatch("createdAt", startDate, endDate)
    },
    {
      $group: {
        _id: "$companyId",
        totalLeads: { $sum: 1 }
      }
    },
    {
      $sort: {
        totalLeads: -1
      }
    },
    {
      $limit: 10
    }
  ]).toArray();

  const ids = result
    .map(item => item._id)
    .filter(Boolean);

  const objectIds = ids
    .filter(id => typeof id === "object" && id._bsontype === "ObjectId");

  const stringIds = ids
    .filter(id => typeof id === "string");

  const companyFilter = [];

  if (objectIds.length) {
    companyFilter.push({
      _id: { $in: objectIds }
    });
  }

  if (stringIds.length) {
    companyFilter.push({
      _id: { $in: stringIds }
    });
  }

  const companyRecords = companyFilter.length
    ? await companies.find({
        $or: companyFilter
      }).project({
        name: 1,
        companyName: 1
      }).toArray()
    : [];

  const companyMap = new Map(
    companyRecords.map(company => [
      company._id.toString(),
      company
    ])
  );

  return result.map(item => {
    const company = companyMap.get(
      item._id?.toString()
    );

    return {
      companyId: item._id?.toString() || null,
      companyName: company?.name || company?.companyName || "Unknown Company",
      totalLeads: item.totalLeads
    };
  });
}

async function getDailyLeadTrend(db, startDate, endDate) {
  const result = await db.collection("leads").aggregate([
    {
      $match: dateMatch("createdAt", startDate, endDate)
    },
    {
      $group: {
        _id: {
          year: { $year: "$createdAt" },
          month: { $month: "$createdAt" },
          day: { $dayOfMonth: "$createdAt" }
        },
        leads: { $sum: 1 }
      }
    },
    {
      $sort: {
        "_id.year": 1,
        "_id.month": 1,
        "_id.day": 1
      }
    }
  ]).toArray();

  return result.map(item => ({
    date: [
      item._id.year,
      String(item._id.month).padStart(2, "0"),
      String(item._id.day).padStart(2, "0")
    ].join("-"),
    leads: item.leads
  }));
}

async function getDashboardSummary(db) {
  const [
    companies,
    users,
    leads,
    subscriptions,
    revenue
  ] = await Promise.all([
    db.collection("companies").countDocuments({}),
    db.collection("users").countDocuments({
      role: { $ne: "super_admin" }
    }),
    db.collection("leads").countDocuments({}),
    db.collection("subscriptions").countDocuments({
      status: { $in: ["active", "trialing"] }
    }),
    db.collection("payments").aggregate([
      {
        $match: {
          status: "paid"
        }
      },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" }
        }
      }
    ]).toArray()
  ]);

  return {
    companies,
    users,
    leads,
    activeSubscriptions: subscriptions,
    recordedRevenue: Number(revenue[0]?.total || 0),
    currency: "INR"
  };
}

export default async function handler(req, res) {
  try {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");

      return sendResponse(
        res,
        405,
        false,
        "Method not allowed."
      );
    }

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

    const range = getDateRange(req.query || {});

    if (!range) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid date range. Check startDate and endDate."
      );
    }

    const db = await connectDB();

    const { startDate, endDate } = range;

    const [
      summary,
      companyReport,
      userReport,
      leadReport,
      subscriptionReport,
      revenueReport,
      topCompanies,
      dailyLeadTrend
    ] = await Promise.all([
      getDashboardSummary(db),
      getCompanyReport(db, startDate, endDate),
      getUserReport(db, startDate, endDate),
      getLeadReport(db, startDate, endDate),
      getSubscriptionReport(db, startDate, endDate),
      getRevenueReport(db, startDate, endDate),
      getTopCompanies(db, startDate, endDate),
      getDailyLeadTrend(db, startDate, endDate)
    ]);

    return sendResponse(
      res,
      200,
      true,
      "Super Admin reports generated successfully.",
      {
        generatedAt: new Date().toISOString(),

        dateRange: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString()
        },

        summary,
        companies: companyReport,
        users: userReport,
        leads: leadReport,
        subscriptions: subscriptionReport,
        revenue: revenueReport,
        topCompanies,
        dailyLeadTrend
      }
    );

  } catch (error) {
    console.error("Super Admin Reports API Error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to generate reports."
    );
  }
}
