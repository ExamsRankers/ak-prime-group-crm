import { randomInt, createHash } from "node:crypto";
import { connectDB } from "../../lib/mongodb.js";
import {
  companySchema,
  validateData
} from "../../lib/validation.js";

const REGISTRATION_COLLECTION = "company_registrations";
const OTP_COLLECTION = "email_verification_otps";

const OTP_EXPIRY_MINUTES = 10;

let indexesPromise;

function hashOTP(email, otp) {
  return createHash("sha256")
    .update(`${email}:${otp}:${process.env.JWT_SECRET}`)
    .digest("hex");
}

async function ensureIndexes(db) {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      db.collection(REGISTRATION_COLLECTION).createIndex(
        { email: 1 },
        { unique: true, name: "registration_email_unique" }
      ),
      db.collection(REGISTRATION_COLLECTION).createIndex(
        { subdomain: 1 },
        { unique: true, name: "registration_subdomain_unique" }
      ),
      db.collection(OTP_COLLECTION).createIndex(
        { email: 1, purpose: 1 },
        { unique: true, name: "email_otp_unique" }
      ),
      db.collection(OTP_COLLECTION).createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: "email_otp_ttl" }
      )
    ]).catch((error) => {
      indexesPromise = null;
      throw error;
    });
  }

  await indexesPromise;
}

async function sendVerificationEmail(email, otp) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [email],
      subject: "PRIME CRM - Verify Your Company Email",
      html: `
        <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;background:#0b1220;color:#fff;border-radius:12px">
          <h2 style="color:#e2bd68">PRIME CRM</h2>
          <h3>Company Email Verification</h3>
          <p>Thank you for registering your company.</p>
          <p>Your verification OTP is:</p>
          <div style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#f2d58d;padding:18px 0">
            ${otp}
          </div>
          <p>This OTP expires in ${OTP_EXPIRY_MINUTES} minutes.</p>
          <p style="color:#aab3c3;font-size:13px">
            If you did not request this verification, please ignore this email.
          </p>
        </div>
      `,
      text: `Your PRIME CRM email verification OTP is ${otp}. It expires in ${OTP_EXPIRY_MINUTES} minutes.`
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error("Resend delivery error:", response.status, errorText);
    throw new Error("Verification email could not be sent.");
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

  let insertedRegistrationId = null;
  let generatedOtpHash = null;

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body)
        : req.body;

    const validation = validateData(companySchema, body || {});

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Please correct the registration details.",
        errors: validation.errors
      });
    }

    if (
      !process.env.JWT_SECRET ||
      process.env.JWT_SECRET.length < 32 ||
      !process.env.RESEND_API_KEY ||
      !process.env.EMAIL_FROM
    ) {
      throw new Error("Required registration email environment variables are missing.");
    }

    const data = validation.data;
    const db = await connectDB();

    await ensureIndexes(db);

    const registrations = db.collection(REGISTRATION_COLLECTION);
    const companies = db.collection("companies");
    const users = db.collection("users");
    const otpCollection = db.collection(OTP_COLLECTION);

    const existingCompany = await companies.findOne({
      subdomain: data.subdomain
    });

    const existingUser = await users.findOne({
      email: data.email
    });

    const existingRegistration = await registrations.findOne({
      $or: [
        { email: data.email },
        { subdomain: data.subdomain }
      ]
    });

    if (existingCompany || existingUser || existingRegistration) {
      return res.status(409).json({
        success: false,
        message: "This email or company subdomain is already registered."
      });
    }

    const now = new Date();

    const registration = {
      companyName: data.companyName,
      ownerName: data.ownerName,
      email: data.email,
      phone: data.phone,
      subdomain: data.subdomain,
      status: "pending_review",
      emailVerified: false,
      emailVerifiedAt: null,
      source: "website",
      createdAt: now,
      updatedAt: now
    };

    const insertResult = await registrations.insertOne(registration);
    insertedRegistrationId = insertResult.insertedId;

    const otp = String(randomInt(100000, 1000000));
    generatedOtpHash = hashOTP(data.email, otp);

    const expiresAt = new Date(
      now.getTime() + OTP_EXPIRY_MINUTES * 60 * 1000
    );

    await otpCollection.updateOne(
      {
        email: data.email,
        purpose: "company_registration"
      },
      {
        $set: {
          email: data.email,
          otpHash: generatedOtpHash,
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
      await sendVerificationEmail(data.email, otp);
    } catch (emailError) {
      await otpCollection.deleteOne({
        email: data.email,
        purpose: "company_registration",
        otpHash: generatedOtpHash
      });

      await registrations.deleteOne({
        _id: insertedRegistrationId
      });

      throw emailError;
    }

    return res.status(201).json({
      success: true,
      message: "Registration submitted. Please verify your email using the OTP sent to your inbox.",
      data: {
        registrationId: String(insertedRegistrationId),
        email: data.email,
        emailVerificationRequired: true,
        otpExpiresInMinutes: OTP_EXPIRY_MINUTES,
        registrationStatus: "pending_review"
      }
    });

  } catch (error) {
    if (error instanceof SyntaxError) {
      return res.status(400).json({
        success: false,
        message: "Invalid request format."
      });
    }

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This email or company subdomain is already registered."
      });
    }

    console.error("Company registration error:", error);

    return res.status(500).json({
      success: false,
      message: "Company registration could not be completed. Please try again later."
    });
  }
}
