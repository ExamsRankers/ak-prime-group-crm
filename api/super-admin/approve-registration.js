import { randomBytes, createHash } from "node:crypto";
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

function hashInvitationToken(token, secret) {
  return createHash("sha256")
    .update(`${token}:${secret}`)
    .digest("hex");
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

async function sendInvitationEmail({
  email,
  ownerName,
  companyName,
  invitationUrl
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    throw new Error("Email service is not configured.");
  }

  const safeName = escapeHtml(ownerName);
  const safeCompany = escapeHtml(companyName);
  const safeUrl = escapeHtml(invitationUrl);

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "Your PRIME CRM company account is approved",
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:25px;color:#182033">
          <h2 style="color:#a77b32">PRIME CRM</h2>
          <h3>Congratulations, ${safeName}!</h3>
          <p>Your company <strong>${safeCompany}</strong> has been approved.</p>
          <p>Your Company Admin account has been created. Set your password using the secure link below.</p>
          <p style="margin:28px 0">
            <a href="${safeUrl}"
              style="background:#b58b45;color:#111827;padding:13px 22px;text-decoration:none;border-radius:6px;font-weight:bold">
              Set Up Admin Account
            </a>
          </p>
          <p>This invitation expires in 24 hours and can only be used once.</p>
          <p>If you did not request this account, please ignore this email.</p>
          <hr style="border:0;border-top:1px solid #ddd">
          <small>PRIME CRM · Apni Company, Apna System, Apni Speed</small>
        </div>
      `
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Invitation email failed: ${errorText.slice(0, 300)}`);
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendResponse(res, 405, false, "Method not allowed.");
  }

  let registrationId;
  let db;
  let companyId;
  let userId;
  let invitationId;
  let lockedRegistrationId;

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

    const body = typeof req.body === "string"
      ? JSON.parse(req.body)
      : req.body || {};

    registrationId = String(body.registrationId || "").trim();

    if (!ObjectId.isValid(registrationId)) {
      return sendResponse(
        res,
        400,
        false,
        "A valid registration ID is required."
      );
    }

    const mongoUri = process.env.MONGODB_URI;
    const jwtSecret = process.env.JWT_SECRET;
    const appUrl = process.env.APP_URL;

    if (!mongoUri || !jwtSecret || jwtSecret.length < 32 || !appUrl) {
      return sendResponse(
        res,
        500,
        false,
        "Server configuration is incomplete."
      );
    }

    db = await connectDB();

    const registrations = db.collection("company_registrations");
    const companies = db.collection("companies");
    const users = db.collection("users");
    const invitations = db.collection("company_admin_invitations");

    const registrationObjectId = new ObjectId(registrationId);

    // Lock the registration so two admins cannot approve it simultaneously.
    const lockResult = await registrations.updateOne(
      {
        _id: registrationObjectId,
        status: "pending_review",
        emailVerified: true
      },
      {
        $set: {
          status: "approving",
          approvalStartedAt: new Date(),
          approvalStartedBy: req.user._id || req.user.id || null,
          updatedAt: new Date()
        }
      }
    );

    if (lockResult.modifiedCount !== 1) {
      const current = await registrations.findOne({
        _id: registrationObjectId
      });

      if (!current) {
        return sendResponse(404, false, "Registration not found.");
      }

      if (!current.emailVerified) {
        return sendResponse(
          400,
          false,
          "The registration email must be verified first."
        );
      }

      return sendResponse(
        409,
        false,
        `Registration cannot be approved. Current status: ${current.status}.`
      );
    }

    lockedRegistrationId = registrationObjectId;

    const registration = await registrations.findOne({
      _id: registrationObjectId,
      status: "approving"
    });

    if (!registration) {
      throw new Error("Locked registration could not be loaded.");
    }

    const email = String(registration.email || "").trim().toLowerCase();
    const subdomain = String(registration.subdomain || "").trim().toLowerCase();

    if (!email || !subdomain || !registration.companyName) {
      throw new Error("Registration is missing required company information.");
    }

    const existingUser = await users.findOne({ email });

    if (existingUser) {
      throw new Error("A user with this email already exists.");
    }

    const existingCompany = await companies.findOne({
      $or: [
        { email },
        { subdomain }
      ]
    });

    if (existingCompany) {
      throw new Error("A company with this email or subdomain already exists.");
    }

    companyId = new ObjectId();
    userId = new ObjectId();
    invitationId = new ObjectId();

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const companyDocument = {
      _id: companyId,
      companyName: registration.companyName,
      ownerName: registration.ownerName,
      email,
      phone: registration.phone,
      subdomain,
      status: "pending_activation",
      subscription: {
        plan: "trial",
        status: "pending_activation"
      },
      createdAt: now,
      updatedAt: now
    };

    const userDocument = {
      _id: userId,
      companyId,
      name: registration.ownerName,
      email,
      phone: registration.phone,
      role: "company_admin",
      status: "invited",
      passwordHash: null,
      createdAt: now,
      updatedAt: now
    };

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashInvitationToken(rawToken, jwtSecret);

    const invitationDocument = {
      _id: invitationId,
      companyId,
      userId,
      email,
      tokenHash,
      purpose: "company_admin_setup",
      usedAt: null,
      createdAt: now,
      expiresAt
    };

    await invitations.createIndex(
      { tokenHash: 1 },
      { unique: true }
    );

    await invitations.createIndex(
      { expiresAt: 1 },
      { expireAfterSeconds: 0 }
    );

    await companies.insertOne(companyDocument);
    await users.insertOne(userDocument);
    await invitations.insertOne(invitationDocument);

    const invitationUrl = new URL(
      "/accept-invitation.html",
      appUrl
    );

    invitationUrl.searchParams.set("token", rawToken);
    invitationUrl.searchParams.set("email", email);

    await sendInvitationEmail({
      email,
      ownerName: registration.ownerName,
      companyName: registration.companyName,
      invitationUrl: invitationUrl.toString()
    });

    const approvalResult = await registrations.updateOne(
      {
        _id: registrationObjectId,
        status: "approving"
      },
      {
        $set: {
          status: "approved",
          approvedAt: new Date(),
          approvedBy: req.user._id || req.user.id || null,
          companyId,
          companyAdminUserId: userId,
          updatedAt: new Date()
        },
        $unset: {
          approvalStartedAt: "",
          approvalStartedBy: ""
        }
      }
    );

    if (approvalResult.modifiedCount !== 1) {
      throw new Error("Could not finalize registration approval.");
    }

    return sendResponse(
      res,
      200,
      true,
      "Company approved. Admin invitation email sent.",
      {
        registrationId,
        companyId: companyId.toString(),
        companyAdminUserId: userId.toString(),
        email,
        invitationExpiresAt: expiresAt
      }
    );

  } catch (error) {
    // Compensating cleanup: remove partially created records.
    if (db) {
      try {
        if (invitationId) {
          await db.collection("company_admin_invitations")
            .deleteOne({ _id: invitationId });
        }

        if (userId) {
          await db.collection("users").deleteOne({ _id: userId });
        }

        if (companyId) {
          await db.collection("companies").deleteOne({ _id: companyId });
        }

        if (lockedRegistrationId) {
          await db.collection("company_registrations").updateOne(
            {
              _id: lockedRegistrationId,
              status: "approving"
            },
            {
              $set: {
                status: "pending_review",
                updatedAt: new Date()
              },
              $unset: {
                approvalStartedAt: "",
                approvalStartedBy: ""
              }
            }
          );
        }
      } catch (cleanupError) {
        console.error("Approval cleanup failed:", cleanupError.message);
      }
    }

    console.error("Company approval error:", error.message);

    return sendResponse(
      res,
      500,
      false,
      error.message || "Company approval failed."
    );
  }
}
