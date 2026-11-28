import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

function sendResponse(res, status, success, message, data = null) {
  return res.status(status).json({
    success,
    message,
    ...(data ? { data } : {})
  });
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function safeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name || user.fullName || user.ownerName || "",
    email: user.email || "",
    phone: user.phone || "",
    role: user.role || "unknown",
    status: user.status || "unknown",
    companyId: user.companyId?.toString?.() || user.companyId || null,
    createdAt: user.createdAt || null,
    lastLoginAt: user.lastLoginAt || null,
    updatedAt: user.updatedAt || null
  };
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
    const users = db.collection("users");
    const companies = db.collection("companies");

    // GET: List and filter users.
    if (req.method === "GET") {
      const page = Math.max(
        1,
        Number.parseInt(req.query?.page || "1", 10) || 1
      );

      const limit = Math.min(
        50,
        Math.max(
          1,
          Number.parseInt(req.query?.limit || "10", 10) || 10
        )
      );

      const search = String(req.query?.search || "").trim();
      const status = String(req.query?.status || "all").trim();
      const role = String(req.query?.role || "all").trim();

      const allowedStatuses = [
        "all",
        "active",
        "invited",
        "suspended",
        "inactive"
      ];

      const allowedRoles = [
        "all",
        "company_admin",
        "manager",
        "team_leader",
        "telecaller",
        "super_admin"
      ];

      if (!allowedStatuses.includes(status)) {
        return sendResponse(
          res,
          400,
          false,
          "Invalid user status filter."
        );
      }

      if (!allowedRoles.includes(role)) {
        return sendResponse(
          res,
          400,
          false,
          "Invalid user role filter."
        );
      }

      const filter = {};

      if (status !== "all") {
        filter.status = status;
      }

      if (role !== "all") {
        filter.role = role;
      }

      if (search) {
        const safeSearch = escapeRegex(search);

        filter.$or = [
          { name: { $regex: safeSearch, $options: "i" } },
          { fullName: { $regex: safeSearch, $options: "i" } },
          { email: { $regex: safeSearch, $options: "i" } },
          { phone: { $regex: safeSearch, $options: "i" } }
        ];
      }

      const skip = (page - 1) * limit;

      const [
        userItems,
        total,
        active,
        invited,
        suspended,
        companyAdmins,
        managers,
        teamLeaders,
        telecallers
      ] = await Promise.all([
        users.find(filter)
          .project({
            passwordHash: 0,
            passwordResetToken: 0,
            resetTokenHash: 0,
            otp: 0,
            otpHash: 0,
            tokens: 0
          })
          .sort({ createdAt: -1, _id: -1 })
          .skip(skip)
          .limit(limit)
          .toArray(),

        users.countDocuments(filter),
        users.countDocuments({ status: "active" }),
        users.countDocuments({ status: "invited" }),
        users.countDocuments({ status: "suspended" }),
        users.countDocuments({ role: "company_admin" }),
        users.countDocuments({ role: "manager" }),
        users.countDocuments({ role: "team_leader" }),
        users.countDocuments({ role: "telecaller" })
      ]);

      const companyIds = [
        ...new Set(
          userItems
            .map(user => user.companyId?.toString?.())
            .filter(Boolean)
        )
      ];

      const companyObjectIds = companyIds
        .filter(id => ObjectId.isValid(id))
        .map(id => new ObjectId(id));

      const companyDocs = companyObjectIds.length
        ? await companies.find({
            _id: { $in: companyObjectIds }
          }).project({
            companyName: 1,
            subdomain: 1
          }).toArray()
        : [];

      const companyMap = new Map(
        companyDocs.map(company => [
          company._id.toString(),
          {
            companyName: company.companyName || "",
            subdomain: company.subdomain || ""
          }
        ])
      );

      const resultUsers = userItems.map(user => {
        const safe = safeUser(user);
        const companyId = safe.companyId;

        return {
          ...safe,
          company: companyId
            ? companyMap.get(String(companyId)) || null
            : null
        };
      });

      return sendResponse(
        res,
        200,
        true,
        "Users loaded successfully.",
        {
          users: resultUsers,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
          },
          summary: {
            total,
            active,
            invited,
            suspended,
            companyAdmins,
            managers,
            teamLeaders,
            telecallers
          }
        }
      );
    }

    // PATCH: Suspend or reactivate a company user.
    if (req.method === "PATCH") {
      const body = typeof req.body === "string"
        ? JSON.parse(req.body)
        : req.body || {};

      const userId = String(body.userId || "").trim();
      const action = String(body.action || "").trim();

      if (!ObjectId.isValid(userId)) {
        return sendResponse(
          res,
          400,
          false,
          "A valid user ID is required."
        );
      }

      if (!["suspend", "reactivate"].includes(action)) {
        return sendResponse(
          res,
          400,
          false,
          "Action must be suspend or reactivate."
        );
      }

      const userObjectId = new ObjectId(userId);

      const targetUser = await users.findOne({
        _id: userObjectId
      });

      if (!targetUser) {
        return sendResponse(
          res,
          404,
          false,
          "User not found."
        );
      }

      // Super Admin accounts cannot be modified here.
      if (targetUser.role === "super_admin") {
        return sendResponse(
          res,
          403,
          false,
          "Super Admin accounts cannot be modified through this API."
        );
      }

      if (!targetUser.companyId) {
        return sendResponse(
          res,
          400,
          false,
          "This user is not linked to a company."
        );
      }

      const companyId = targetUser.companyId;

      const companyObjectId = ObjectId.isValid(String(companyId))
        ? new ObjectId(String(companyId))
        : null;

      const company = companyObjectId
        ? await companies.findOne({ _id: companyObjectId })
        : await companies.findOne({ _id: companyId });

      if (!company) {
        return sendResponse(
          res,
          404,
          false,
          "Associated company not found."
        );
      }

      if (action === "suspend") {
        if (targetUser.status !== "active") {
          return sendResponse(
            res,
            409,
            false,
            "Only active users can be suspended."
          );
        }

        if (company.status === "suspended") {
          return sendResponse(
            res,
            409,
            false,
            "This company is already suspended."
          );
        }

        const result = await users.updateOne(
          {
            _id: userObjectId,
            status: "active",
            role: { $ne: "super_admin" }
          },
          {
            $set: {
              status: "suspended",
              suspendedAt: new Date(),
              suspendedBy: req.user._id || req.user.id || null,
              updatedAt: new Date()
            }
          }
        );

        if (result.modifiedCount !== 1) {
          return sendResponse(
            res,
            409,
            false,
            "User status changed. Refresh and try again."
          );
        }

        return sendResponse(
          res,
          200,
          true,
          "User suspended successfully.",
          {
            userId,
            status: "suspended"
          }
        );
      }

      if (action === "reactivate") {
        if (targetUser.status !== "suspended") {
          return sendResponse(
            res,
            409,
            false,
            "Only suspended users can be reactivated."
          );
        }

        if (company.status !== "active") {
          return sendResponse(
            res,
            409,
            false,
            "Reactivate the associated company before reactivating this user."
          );
        }

        const result = await users.updateOne(
          {
            _id: userObjectId,
            status: "suspended",
            role: { $ne: "super_admin" }
          },
          {
            $set: {
              status: "active",
              reactivatedAt: new Date(),
              reactivatedBy: req.user._id || req.user.id || null,
              updatedAt: new Date()
            },
            $unset: {
              suspendedAt: "",
              suspendedBy: ""
            }
          }
        );

        if (result.modifiedCount !== 1) {
          return sendResponse(
            res,
            409,
            false,
            "User status changed. Refresh and try again."
          );
        }

        return sendResponse(
          res,
          200,
          true,
          "User reactivated successfully.",
          {
            userId,
            status: "active"
          }
        );
      }
    }

    res.setHeader("Allow", "GET, PATCH");

    return sendResponse(
      res,
      405,
      false,
      "Method not allowed."
    );

  } catch (error) {
    console.error("Super Admin users API error:", error.message);

    return sendResponse(
      res,
      500,
      false,
      "Unable to process user management request."
    );
  }
}
