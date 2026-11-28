import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { connectDB } from "../../lib/mongodb.js";
import { hashPassword } from "../../lib/password.js";

function sendResponse(res, status, success, message, data = null) {
  return res.status(status).json({
    success,
    message,
    ...(data ? { data } : {})
  });
}

function hashToken(token, secret) {
  return createHash("sha256")
    .update(`${token}:${secret}`)
    .digest("hex");
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendResponse(res, 405, false, "Method not allowed.");
  }

  let claimedInvitation = null;

  try {
    const body = typeof req.body === "string"
      ? JSON.parse(req.body)
      : req.body || {};

    const token = String(body.token || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const confirmPassword = String(body.confirmPassword || "");

    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return sendResponse(400, false, "Invalid invitation token.");
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendResponse(400, false, "Enter a valid email address.");
    }

    if (password.length < 8 || password.length > 128) {
      return sendResponse(
        400,
        false,
        "Password must be between 8 and 128 characters."
      );
    }

    if (password !== confirmPassword) {
      return sendResponse(400, false, "Passwords do not match.");
    }

    const secret = process.env.JWT_SECRET;

    if (!secret || secret.length < 32) {
      return sendResponse(
        500,
        false,
        "Server security configuration is incomplete."
      );
    }

    const db = await connectDB();

    const invitations = db.collection("company_admin_invitations");
    const users = db.collection("users");
    const companies = db.collection("companies");

    const tokenHash = hashToken(token, secret);
    const now = new Date();

    // Claim the invitation exactly once.
    claimedInvitation = await invitations.findOneAndUpdate(
      {
        tokenHash,
        email,
        purpose: "company_admin_setup",
        usedAt: null,
        expiresAt: { $gt: now },
        processingAt: null
      },
      {
        $set: {
          processingAt: now
        }
      },
      {
        returnDocument: "after"
      }
    );

    if (!claimedInvitation) {
      return sendResponse(
        400,
        false,
        "Invitation is invalid, expired, or already used."
      );
    }

    if (
      !claimedInvitation.userId ||
      !claimedInvitation.companyId
    ) {
      throw new Error("Invitation is missing account information.");
    }

    const passwordHash = await hashPassword(password);

    const userResult = await users.updateOne(
      {
        _id: claimedInvitation.userId,
        companyId: claimedInvitation.companyId,
        email,
        role: "company_admin",
        status: "invited",
        passwordHash: null
      },
      {
        $set: {
          passwordHash,
          status: "active",
          passwordSetAt: now,
          activatedAt: now,
          updatedAt: now
        }
      }
    );

    if (userResult.modifiedCount !== 1) {
      throw new Error(
        "Admin account is not eligible for activation."
      );
    }

    const companyResult = await companies.updateOne(
      {
        _id: claimedInvitation.companyId,
        status: "pending_activation"
      },
      {
        $set: {
          status: "active",
          "subscription.status": "trial",
          activatedAt: now,
          updatedAt: now
        }
      }
    );

    if (companyResult.modifiedCount !== 1) {
      // Roll back user activation if company activation failed.
      await users.updateOne(
        {
          _id: claimedInvitation.userId,
          companyId: claimedInvitation.companyId,
          email,
          status: "active"
        },
        {
          $set: {
            status: "invited",
            passwordHash: null,
            updatedAt: new Date()
          },
          $unset: {
            passwordSetAt: "",
            activatedAt: ""
          }
        }
      );

      throw new Error(
        "Company could not be activated. Please contact support."
      );
    }

    const consumeResult = await invitations.updateOne(
      {
        _id: claimedInvitation._id,
        processingAt: now,
        usedAt: null
      },
      {
        $set: {
          usedAt: new Date()
        },
        $unset: {
          processingAt: ""
        }
      }
    );

    if (consumeResult.modifiedCount !== 1) {
      throw new Error("Could not finalize invitation activation.");
    }

    return sendResponse(
      res,
      200,
      true,
      "Your PRIME CRM account is activated. You can now log in.",
      {
        email,
        role: "company_admin",
        loginUrl: "/login.html"
      }
    );

  } catch (error) {
    // Release an invitation claim if activation did not finish.
    if (claimedInvitation?._id) {
      try {
        const db = await connectDB();

        await db.collection("company_admin_invitations").updateOne(
          {
            _id: claimedInvitation._id,
            usedAt: null
          },
          {
            $unset: {
              processingAt: ""
            }
          }
        );
      } catch (releaseError) {
        console.error(
          "Invitation claim release failed:",
          releaseError.message
        );
      }
    }

    console.error("Invitation activation error:", error.message);

    return sendResponse(
      res,
      500,
      false,
      error.message || "Account activation failed."
    );
  }
}
