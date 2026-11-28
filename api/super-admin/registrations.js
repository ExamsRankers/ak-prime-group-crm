import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

const COLLECTION = "company_registrations";

const ALLOWED_STATUSES = [
  "pending_review",
  "approved",
  "rejected"
];

function sendError(res, status, message) {
  return res.status(status).json({
    success: false,
    message
  });
}

function safeRegistration(registration) {
  return {
    id: String(registration._id),
    companyName: registration.companyName,
    ownerName: registration.ownerName,
    email: registration.email,
    phone: registration.phone,
    subdomain: registration.subdomain,
    status: registration.status,
    emailVerified: registration.emailVerified === true,
    emailVerifiedAt: registration.emailVerifiedAt || null,
    rejectionReason: registration.rejectionReason || null,
    createdAt: registration.createdAt,
    updatedAt: registration.updatedAt,
    reviewedAt: registration.reviewedAt || null
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  try {
    // Authentication
    await authenticateRequest(req);

    if (!req.user) {
      return sendError(res, 401, "Authentication required.");
    }

    // Only Super Admin can access this API.
    if (req.user.role !== "super_admin") {
      return sendError(
        res,
        403,
        "You do not have permission to manage company registrations."
      );
    }

    const db = await connectDB();
    const registrations = db.collection(COLLECTION);

    // GET: List company registrations.
    if (req.method === "GET") {
      const query = req.query || {};

      const page = Math.max(
        1,
        Math.min(100000, Number.parseInt(query.page, 10) || 1)
      );

      const limit = Math.max(
        1,
        Math.min(50, Number.parseInt(query.limit, 10) || 20)
      );

      const status = query.status || "all";

      if (
        status !== "all" &&
        !ALLOWED_STATUSES.includes(status)
      ) {
        return sendError(res, 400, "Invalid registration status.");
      }

      const filter = {};

      if (status !== "all") {
        filter.status = status;
      }

      const skip = (page - 1) * limit;

      const [items, total, summary] = await Promise.all([
        registrations
          .find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .toArray(),

        registrations.countDocuments(filter),

        Promise.all([
          registrations.countDocuments({
            status: "pending_review"
          }),
          registrations.countDocuments({
            status: "approved"
          }),
          registrations.countDocuments({
            status: "rejected"
          }),
          registrations.countDocuments({
            emailVerified: true
          })
        ])
      ]);

      return res.status(200).json({
        success: true,
        data: {
          registrations: items.map(safeRegistration),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
          },
          summary: {
            pending: summary[0],
            approved: summary[1],
            rejected: summary[2],
            emailVerified: summary[3]
          }
        }
      });
    }

    // PATCH: Approve or reject a registration.
    if (req.method === "PATCH") {
      const body =
        typeof req.body === "string"
          ? JSON.parse(req.body)
          : req.body;

      const registrationId = body?.registrationId;
      const action = body?.action;
      const rejectionReason = body?.rejectionReason;

      if (
        typeof registrationId !== "string" ||
        !ObjectId.isValid(registrationId)
      ) {
        return sendError(res, 400, "Invalid registration ID.");
      }

      if (!["approve", "reject"].includes(action)) {
        return sendError(
          res,
          400,
          "Action must be approve or reject."
        );
      }

      if (
        action === "reject" &&
        (
          typeof rejectionReason !== "string" ||
          rejectionReason.trim().length < 3 ||
          rejectionReason.trim().length > 500
        )
      ) {
        return sendError(
          res,
          400,
          "Please provide a rejection reason between 3 and 500 characters."
        );
      }

      const id = new ObjectId(registrationId);
      const now = new Date();

      const registration = await registrations.findOne({
        _id: id
      });

      if (!registration) {
        return sendError(res, 404, "Registration not found.");
      }

      if (registration.status !== "pending_review") {
        return sendError(
          res,
          409,
          "This registration has already been reviewed."
        );
      }

      if (action === "approve" && registration.emailVerified !== true) {
        return sendError(
          res,
          400,
          "Please verify the company email before approval."
        );
      }

      const newStatus =
        action === "approve" ? "approved" : "rejected";

      const update = {
        $set: {
          status: newStatus,
          reviewedAt: now,
          reviewedBy: String(req.user._id || req.user.id || ""),
          updatedAt: now
        }
      };

      if (action === "reject") {
        update.$set.rejectionReason = rejectionReason.trim();
      } else {
        update.$unset = {
          rejectionReason: ""
        };
      }

      // Conditional update prevents two admins reviewing the
      // same pending registration at the same time.
      const result = await registrations.updateOne(
        {
          _id: id,
          status: "pending_review",
          ...(action === "approve"
            ? { emailVerified: true }
            : {})
        },
        update
      );

      if (result.modifiedCount !== 1) {
        return sendError(
          res,
          409,
          "Registration status changed. Please refresh and try again."
        );
      }

      const updatedRegistration = await registrations.findOne({
        _id: id
      });

      return res.status(200).json({
        success: true,
        message:
          action === "approve"
            ? "Company registration approved successfully."
            : "Company registration rejected successfully.",
        data: safeRegistration(updatedRegistration)
      });
    }

    res.setHeader("Allow", "GET, PATCH");

    return sendError(res, 405, "Method not allowed.");

  } catch (error) {
    if (error instanceof SyntaxError) {
      return sendError(res, 400, "Invalid JSON request.");
    }

    console.error("Super Admin registrations API error:", error);

    return sendError(
      res,
      500,
      "Unable to process company registrations right now."
    );
  }
}
