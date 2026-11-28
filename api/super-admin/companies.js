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

function safeCompany(company) {
  return {
    id: company._id.toString(),
    companyName: company.companyName || "",
    ownerName: company.ownerName || "",
    email: company.email || "",
    phone: company.phone || "",
    subdomain: company.subdomain || "",
    status: company.status || "unknown",
    subscription: {
      plan: company.subscription?.plan || "trial",
      status: company.subscription?.status || "unknown"
    },
    createdAt: company.createdAt || null,
    activatedAt: company.activatedAt || null,
    updatedAt: company.updatedAt || null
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
    const companies = db.collection("companies");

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

      const allowedStatuses = [
        "all",
        "active",
        "pending_activation",
        "suspended"
      ];

      if (!allowedStatuses.includes(status)) {
        return sendResponse(
          res,
          400,
          false,
          "Invalid company status filter."
        );
      }

      const filter = {};

      if (status !== "all") {
        filter.status = status;
      }

      if (search) {
        const safeSearch = escapeRegex(search);

        filter.$or = [
          { companyName: { $regex: safeSearch, $options: "i" } },
          { ownerName: { $regex: safeSearch, $options: "i" } },
          { email: { $regex: safeSearch, $options: "i" } },
          { phone: { $regex: safeSearch, $options: "i" } },
          { subdomain: { $regex: safeSearch, $options: "i" } }
        ];
      }

      const skip = (page - 1) * limit;

      const [items, total, active, pending, suspended] =
        await Promise.all([
          companies.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit)
            .toArray(),

          companies.countDocuments(filter),

          companies.countDocuments({ status: "active" }),
          companies.countDocuments({ status: "pending_activation" }),
          companies.countDocuments({ status: "suspended" })
        ]);

      return sendResponse(
        res,
        200,
        true,
        "Companies loaded successfully.",
        {
          companies: items.map(safeCompany),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
          },
          summary: {
            total: active + pending + suspended,
            active,
            pendingActivation: pending,
            suspended
          }
        }
      );
    }

    if (req.method === "PATCH") {
      const body = typeof req.body === "string"
        ? JSON.parse(req.body)
        : req.body || {};

      const companyId = String(body.companyId || "").trim();
      const action = String(body.action || "").trim();

      if (!ObjectId.isValid(companyId)) {
        return sendResponse(
          res,
          400,
          false,
          "A valid company ID is required."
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

      const companyObjectId = new ObjectId(companyId);
      const currentCompany = await companies.findOne({
        _id: companyObjectId
      });

      if (!currentCompany) {
        return sendResponse(404, false, "Company not found.");
      }

      if (action === "suspend") {
        if (currentCompany.status !== "active") {
          return sendResponse(
            409,
            false,
            "Only active companies can be suspended."
          );
        }

        const updateResult = await companies.updateOne(
          {
            _id: companyObjectId,
            status: "active"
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

        if (updateResult.modifiedCount !== 1) {
          return sendResponse(
            409,
            false,
            "Company status changed. Refresh and try again."
          );
        }

        // Disable active users of this company.
        // Preserve their original status for controlled restoration.
        await db.collection("users").updateMany(
          {
            companyId: companyObjectId,
            status: "active"
          },
          {
            $set: {
              status: "suspended",
              suspendedAt: new Date()
            }
        });

        return sendResponse(
          res,
          200,
          true,
          "Company suspended successfully.",
          {
            companyId,
            status: "suspended"
          }
        );
      }

      if (action === "reactivate") {
        if (currentCompany.status !== "suspended") {
          return sendResponse(
            res,
            409,
            false,
            "Only suspended companies can be reactivated."
          );
        }

        const updateResult = await companies.updateOne(
          {
            _id: companyObjectId,
            status: "suspended"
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

        if (updateResult.modifiedCount !== 1) {
          return sendResponse(
            res,
            409,
            false,
            "Company status changed. Refresh and try again."
          );
        }

        // Reactivate only company admins automatically.
        // Other users should be restored through a separate admin workflow.
        await db.collection("users").updateMany(
          {
            companyId: companyObjectId,
            role: "company_admin",
            status: "suspended"
          },
          {
            $set: {
              status: "active",
              reactivatedAt: new Date(),
              updatedAt: new Date()
            },
            $unset: {
              suspendedAt: ""
            }
          }
        );

        return sendResponse(
          res,
          200,
          true,
          "Company reactivated successfully. Company Admin access restored.",
          {
            companyId,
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
    console.error("Super Admin companies API error:", error.message);

    return sendResponse(
      res,
      500,
      false,
      "Unable to process company management request."
    );
  }
}
