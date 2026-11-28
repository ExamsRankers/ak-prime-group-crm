import { createHash } from "node:crypto";
import { connectDB } from "../../lib/mongodb.js";
import { emailSchema } from "../../lib/validation.js";

const OTP_COLLECTION = "email_verification_otps";
const REGISTRATION_COLLECTION = "company_registrations";

let indexesPromise;

function hashOTP(email, otp) {
  return createHash("sha256")
    .update(`${email}:${otp}:${process.env.JWT_SECRET}`)
    .digest("hex");
}

async function ensureIndexes(db) {
  if (!indexesPromise) {
    indexesPromise = db.collection(OTP_COLLECTION)
      .createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: "email_otp_ttl" }
      )
      .catch((error) => {
        indexesPromise = null;
        throw error;
      });
  }

  await indexesPromise;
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
    const otp = body?.otp;

    if (!emailResult.success) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address."
      });
    }

    if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid 6-digit OTP."
      });
    }

    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      throw new Error("JWT_SECRET is not configured correctly.");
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
      return res.status(400).json({
        success: false,
        message: "No pending email verification was found for this address."
      });
    }

    const now = new Date();
    const otpHash = hashOTP(email, otp);

    // Atomically consume the OTP so it cannot be reused.
    const otpRecord = await otpCollection.findOneAndUpdate(
      {
        email,
        purpose: "company_registration",
        otpHash,
        usedAt: null,
        expiresAt: { $gt: now }
      },
      {
        $set: {
          usedAt: now
        }
      },
      {
        returnDocument: "after"
      }
    );

    if (!otpRecord) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired OTP. Please request a new OTP."
      });
    }

    const updateResult = await registrations.updateOne(
      {
        _id: registration._id,
        status: "pending_review",
        emailVerified: { $ne: true }
      },
      {
        $set: {
          emailVerified: true,
          emailVerifiedAt: now,
          updatedAt: now
        }
      }
    );

    if (updateResult.modifiedCount !== 1) {
      return res.status(409).json({
        success: false,
        message: "Email verification could not be completed. Please try again."
      });
    }

    // Remove any remaining OTPs for this registration.
    await otpCollection.deleteMany({
      email,
      purpose: "company_registration"
    });

    return res.status(200).json({
      success: true,
      message: "Email verified successfully. Your company registration is now awaiting admin approval.",
      data: {
        emailVerified: true,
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

    console.error("OTP verification error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to verify OTP right now. Please try again later."
    });
  }
}
