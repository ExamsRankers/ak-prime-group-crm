import { randomInt, createHash } from "node:crypto";
import { connectDB } from "../../lib/mongodb.js";
import { emailSchema } from "../../lib/validation.js";

const OTP_COLLECTION = "email_verification_otps";
const REGISTRATION_COLLECTION = "company_registrations";

const OTP_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 60;

let indexesPromise;

function hashOTP(email, otp) {
  return createHash("sha256")
    .update(`${email}:${otp}:${process.env.JWT_SECRET}`)
    .digest("hex");
}

async function ensureIndexes(db) {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      db.collection(OTP_COLLECTION).createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: "email_otp_ttl" }
      ),
      db.collection(OTP_COLLECTION).createIndex(
        { email: 1, purpose: 1 },
        { unique: true, name: "email_otp_unique" }
      )
    ]).catch((error) => {
      indexesPromise = null;
      throw error;
    });
  }

  await indexesPromise;
}

async function sendEmail(email, otp) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [email],
      subject: "PRIME CRM - Email Verification OTP",
      html: `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;background:#0b1220;color:#ffffff;border-radius:12px">
          <h2 style="color:#e2bd68">PRIME CRM</h2>
          <h3>Email Verification</h3>
          <p>Your verification OTP is:</p>
          <div style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#f2d58d;padding:18px 0">
            ${otp}
          </div>
          <p>This OTP expires in ${OTP_EXPIRY_MINUTES} minutes.</p>
          <p style="color:#aab3c3;font-size:13px">
            If you did not request this OTP, you can ignore this email.
          </p>
        </div>
      `,
      text: `Your PRIME CRM verification OTP is ${otp}. It expires in ${OTP_EXPIRY_MINUTES} minutes.`
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error("Resend email delivery failed:", response.status, errorText);
    throw new Error("Email delivery failed.");
  }

  return response.json();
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

    const emailResult = emailSchema.safeParse(body?.email || "");

    if (!emailResult.success) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address."
      });
    }

    if (
      !process.env.JWT_SECRET ||
      process.env.JWT_SECRET.length < 32 ||
      !process.env.RESEND_API_KEY ||
      !process.env.EMAIL_FROM
    ) {
      throw new Error("OTP email environment variables are not configured.");
    }

    const email = emailResult.data;
    const db = await connectDB();

    await ensureIndexes(db);

    const registrations = db.collection(REGISTRATION_COLLECTION);
    const otpCollection = db.collection(OTP_COLLECTION);

    const registration = await registrations.findOne({
      email,
      status: "pending_review",
      emailVerified: { $ne: true }
    });

    if (!registration) {
      return res.status(404).json({
        success: false,
        message: "No pending company registration was found for this email."
      });
    }

    const now = new Date();

    const existingOTP = await otpCollection.findOne({
      email,
      purpose: "company_registration"
    });

    if (existingOTP?.lastSentAt) {
      const elapsedSeconds =
        (now.getTime() - existingOTP.lastSentAt.getTime()) / 1000;

      if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
        const remaining = Math.ceil(
          RESEND_COOLDOWN_SECONDS - elapsedSeconds
        );

        return res.status(429).json({
          success: false,
          message: `Please wait ${remaining} seconds before requesting another OTP.`,
          retryAfterSeconds: remaining
        });
      }
    }

    // Generate a cryptographically secure six-digit OTP.
    const otp = String(randomInt(100000, 1000000));
    const otpHash = hashOTP(email, otp);

    const expiresAt = new Date(
      now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000
    );

    // Save only the OTP hash, never the plain OTP.
    await otpCollection.updateOne(
      {
        email,
        purpose: "company_registration"
      },
      {
        $set: {
          email,
          otpHash,
          purpose: "company_registration",
          createdAt: now,
          lastSentAt: now,
          expiresAt,
          usedAt: null
        }
      },
      { upsert: true }
    );

    try {
      await sendEmail(email, otp);
    } catch (emailError) {
      await otpCollection.deleteOne({
        email,
        purpose: "company_registration",
        otpHash
      });

      throw emailError;
    }

    return res.status(200).json({
      success: true,
      message: "Verification OTP sent successfully.",
      data: {
        email,
        expiresInMinutes: OTP_EXPIRY_MINUTES,
        resendAfterSeconds: RESEND_COOLDOWN_SECONDS
      }
    });

  } catch (error) {
    if (error instanceof SyntaxError) {
      return res.status(400).json({
        success: false,
        message: "Invalid request format."
      });
    }

    console.error("Send OTP API error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to send OTP right now. Please try again later."
    });
  }
}
