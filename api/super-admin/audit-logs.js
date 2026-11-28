import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

function sendResponse(res, status, success, message, data = null) {
  return res.status(status).json({
    success,
    message,
    ...(data !== null ? { data } : {})
  });
}

function parseLimit(value, fallback = 25) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isInteger(parsed)) return fallback;

  return Math.min(Math.max(parsed, 1), 100);
}

function parsePage(value) {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isInteger(parsed)) return 1;

  return Math.max(parsed, 1);
}

function parseDate(value) {
  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function safeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getCompanyIdFilter(value) {
  if (!value) return null;

  if (ObjectId.isValid(value)) {
    return {
      $in: [new ObjectId(value), value]
    };
  }

  return value;
}

function safeLog(log) {
  return {
    id: log._id?.toString(),
    companyId: log.companyId?.toString?.() || log.companyId || null,
    userId: log.userId?.toString?.() || log.userId || null,
    actorName: log.actorName || log.userName || "Unknown User",
    actorEmail: log.actorEmail || null,
    actorRole: log.actorRole || log.role || "unknown",
    action: log.action || "unknown",
    module: log.module || "system",
    description: log.description || "",
    targetType: log.targetType || null,
    targetId: log.targetId?.toString?.() || log.targetId || null,
    ipAddress: log.ipAddress || null,
    userAgent: log.userAgent || null,
    metadata: log.metadata || {},
    createdAt: log.createdAt || null
  };
}

function getDateFilter(startDate, endDate) {
  if (!startDate && !endDate) return {};

  const filter = {};

  if (startDate || endDate) {
    filter.createdAt = {};

    if (startDate) {
      filter.createdAt.$gte = startDate;
    }

    if (endDate) {
      filter.createdAt.$lte = endDate;
    }
  }

  return filter;
}

async function createIndexes(collection) {
  await Promise.all([
    collection.createIndex({
      createdAt: -1
    }),

    collection.createIndex({
      companyId: 1,
      createdAt: -1
    }),

    collection.createIndex({
      userId: 1,
      createdAt: -1
    }),

    collection.createIndex({
      action: 1,
      createdAt: -1
    }),

    collection.createIndex({
      module: 1,
      createdAt: -1
    })
  ]);
}

async function getSummary(collection, baseFilter) {
  const [total, actions, modules, actors] = await Promise.all([
    collection.countDocuments(baseFilter),

    collection.aggregate([
      {
        $match: baseFilter
      },
      {
        $group: {
          _id: "$action",
          count: {
            $sum: 1
          }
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
    ]).toArray(),

    collection.aggregate([
      {
        $match: baseFilter
      },
      {
        $group: {
          _id: "$module",
          count: {
            $sum: 1
          }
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
    ]).toArray(),

    collection.aggregate([
      {
        $match: baseFilter
      },
      {
        $group: {
          _id: "$userId",
          actorName: {
            $first: "$actorName"
          },
          actorEmail: {
            $first: "$actorEmail"
          },
          count: {
            $sum: 1
          }
        }
      },
      {
        $sort: {
          count: -1
        }
      },
      {
        $limit: 5
      }
    ]).toArray()
  ]);

  return {
    total,
    actions: actions.map(item => ({
      action: item._id || "unknown",
      count: item.count
    })),
    modules: modules.map(item => ({
      module: item._id || "unknown",
      count: item.count
    })),
    topActors: actors.map(item => ({
      userId: item._id?.toString?.() || item._id || null,
      name: item.actorName || "Unknown User",
      email: item.actorEmail || null,
      count: item.count
    }))
  };
}

export default async function handler(req, res) {
  try {
    if (!["GET", "POST"].includes(req.method)) {
      res.setHeader("Allow", "GET, POST");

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

    const db = await connectDB();
    const collection = db.collection("audit_logs");

    await createIndexes(collection);

    /*
     * POST: Create an audit event.
     *
     * This endpoint is intended for controlled system/admin events.
     * Do not use client-supplied actor identity.
     */
    if (req.method === "POST") {
      const body = typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : (req.body || {});

      const allowedActions = [
        "system.audit_test",
        "system.note"
      ];

      if (!allowedActions.includes(body.action)) {
        return sendResponse(
          res,
          400,
          false,
          "Unsupported audit action."
        );
      }

      const description = String(body.description || "").trim();

      if (!description || description.length > 500) {
        return sendResponse(
          res,
          400,
          false,
          "Description is required and must be under 500 characters."
        );
      }

      const log = {
        companyId: null,
        userId: new ObjectId(user.id),
        actorName: user.name || user.fullName || user.email || "Super Admin",
        actorEmail: user.email || null,
        actorRole: user.role,
        action: body.action,
        module: "system",
        description,
        targetType: null,
        targetId: null,
        ipAddress: null,
        userAgent: null,
        metadata: {},
        createdAt: new Date()
      };

      const result = await collection.insertOne(log);

      return sendResponse(
        res,
        201,
        true,
        "Audit log created successfully.",
        {
          log: safeLog({
            ...log,
            _id: result.insertedId
          })
        }
      );
    }

    /*
     * GET: Read audit logs.
     */
    const query = req.query || {};

    const page = parsePage(query.page);
    const limit = parseLimit(query.limit, 25);
    const skip = (page - 1) * limit;

    const filter = {};

    const startDate = parseDate(query.startDate);
    const endDate = parseDate(query.endDate);

    if (query.startDate && !startDate) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid startDate."
      );
    }

    if (query.endDate && !endDate) {
      return sendResponse(
        res,
        400,
        false,
        "Invalid endDate."
      );
    }

    if (startDate && endDate && startDate > endDate) {
      return sendResponse(
        res,
        400,
        false,
        "startDate cannot be after endDate."
      );
    }

    Object.assign(
      filter,
      getDateFilter(startDate, endDate)
    );

    if (query.action) {
      filter.action = String(query.action).slice(0, 100);
    }

    if (query.module) {
      filter.module = String(query.module).slice(0, 100);
    }

    if (query.role) {
      filter.actorRole = String(query.role).slice(0, 50);
    }

    if (query.companyId) {
      const companyId = getCompanyIdFilter(
        String(query.companyId)
      );

      if (!companyId) {
        return sendResponse(
          res,
          400,
          false,
          "Invalid companyId."
        );
      }

      filter.companyId = companyId;
    }

    if (query.userId) {
      const userId = String(query.userId);

      if (!ObjectId.isValid(userId)) {
        return sendResponse(
          res,
          400,
          false,
          "Invalid userId."
        );
      }

      filter.userId = new ObjectId(userId);
    }

    if (query.search) {
      const search = safeRegex(
        String(query.search).trim().slice(0, 100)
      );

      filter.$or = [
        {
          actorName: {
            $regex: search,
            $options: "i"
          }
        },
        {
          actorEmail: {
            $regex: search,
            $options: "i"
          }
        },
        {
          description: {
            $regex: search,
            $options: "i"
          }
        },
        {
          action: {
            $regex: search,
            $options: "i"
          }
        },
        {
          module: {
            $regex: search,
            $options: "i"
          }
        }
      ];
    }

    const [total, logs, summary] = await Promise.all([
      collection.countDocuments(filter),

      collection.find(filter)
        .sort({
          createdAt: -1,
          _id: -1
        })
        .skip(skip)
        .limit(limit)
        .toArray(),

      getSummary(collection, filter)
    ]);

    return sendResponse(
      res,
      200,
      true,
      "Audit logs fetched successfully.",
      {
        logs: logs.map(safeLog),

        summary,

        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
          hasNextPage: page * limit < total,
          hasPreviousPage: page > 1
        },

        filters: {
          startDate: startDate?.toISOString() || null,
          endDate: endDate?.toISOString() || null,
          action: query.action || null,
          module: query.module || null,
          role: query.role || null,
          companyId: query.companyId || null,
          userId: query.userId || null,
          search: query.search || null
        }
      }
    );

  } catch (error) {
    console.error("Super Admin Audit Logs API Error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to process audit logs."
    );
  }
}
