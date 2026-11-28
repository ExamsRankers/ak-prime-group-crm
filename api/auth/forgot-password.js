import { randomBytes, createHash, randomUUID } from "node:crypto";
import { connectDB } from "../../lib/mongodb.js";
import { emailSchema } from "../../lib/validation.js";

const TOKEN_COLLECTION = "password_reset_tokens";

const GENERIC_MESSAGE =
  "If an eligible account exists, password reset instructions will be sent to its registered email address.";

let indexesPromise;

async function ensureIndexes(db) {
  if (!indexesPromise) {
    indexesPromise = db.collection(TOKEN_COLLECTION)
      .createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: "password_reset_ttl" }
      )
      .catch((error) => {
        indexesPromise = null;
        throw error;
      });
  }

  await indexesPromise;
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body)
        : req.body;

    const validation = emailSchema.safeParse(body?.email || "");

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address."
      });
    }

    const email = validation.data;

    // Email service configuration is required before processing requests.
    const apiKey = process.env.RESEND_API_KEY;
    const emailFrom = process.env.EMAIL_FROM;
    const appUrl = process.env.APP_URL;

    if (!apiKey || !emailFrom || !appUrl) {
      console.error("Password recovery email configuration is missing.");

      return res.status(503).json({
        success: false,
        message: "Password recovery is temporarily unavailable. Please try again later."
      });
    }

    const baseUrl = new URL(appUrl);

    if (
      baseUrl.protocol !== "https:" &&
      baseUrl.hostname !== "localhost"
    ) {
      throw new Error("APP_URL must use HTTPS.");
    }

    const db = await connectDB();

    await ensureIndexes(db);

    const user = await db.collection("users").findOne({
      email,
      status: "active"
    });

    // Do not reveal whether an email is registered.
    if (!user) {
      return res.status(200).json({
        success: true,
        message: GENERIC_MESSAGE
      });
    }

    // Generate a cryptographically secure one-time token.
    const token = randomBytes(32).toString("hex");
    const tokenHash = hashToken(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);

    const resetRecord = {
      resetId: randomUUID(),
      userId: user._id,
      tokenHash,
      createdAt: now,
      expiresAt,
      usedAt: null
    };

    const tokenCollection = db.collection(TOKEN_COLLECTION);

    await tokenCollection.insertOne(resetRecord);

    const resetUrl = new URL("/reset-password.html", baseUrl);

    resetUrl.searchParams.set("token", token);
    resetUrl.searchParams.set("email", email);

    const emailPayload = {
      from: emailFrom,
      to: [email],
      subject: "Reset your PRIME CRM password",
      html: `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#182338;padding:25px">
          <h2 style="color:#b88935">PRIME CRM</h2>
          <h3>Password Reset Request</h3>
          <p>We received a request to reset your PRIME CRM password.</p>
          <p>
            <a href="${resetUrl.toString()}"
               style="display:inline-block;padding:13px 22px;background:#c2933e;color:#080d19;text-decoration:none;border-radius:7px;font-weight:bold">
              Reset Password
            </a>
          </p>
          <p>This link expires in 30 minutes and can only be used once.</p>
          <p>If you did not request this reset, you can ignore this email.</p>
          <hr>
          <small>PRIME CRM Security Team</small>
        </div>
      `
    };

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(emailPayload)
    });

    if (!emailResponse.ok) {
      const errorText = await emailResponse.text();

      console.error("Password reset email delivery failed:", errorText);

      await tokenCollection.deleteOne({
        resetId: resetRecord.resetId
      });

      return res.status(502).json({
        success: false,
        message: "Unable to send password reset email. Please try again later."
      });
    }

    return res.status(200).json({
      success: true,
      message: GENERIC_MESSAGE
    });

  } catch (error) {
    console.error("Forgot password API error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to process your request. Please try again later."
    });
  }
}
