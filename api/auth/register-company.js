import { randomUUID } from "node:crypto";
import { connectDB } from "../../lib/mongodb.js";
import { companySchema, validateData } from "../../lib/validation.js";

const COLLECTION = "company_registrations";

let indexesPromise;

async function ensureIndexes(db) {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      db.collection(COLLECTION).createIndex(
        { email: 1 },
        { unique: true, name: "registration_email_unique" }
      ),
      db.collection(COLLECTION).createIndex(
        { subdomain: 1 },
        { unique: true, name: "registration_subdomain_unique" }
      ),
      db.collection(COLLECTION).createIndex(
        { registrationId: 1 },
        { unique: true, name: "registration_id_unique" }
      )
    ]).catch((error) => {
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

    const validation = validateData(companySchema, body || {});

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Please check the registration details.",
        errors: validation.errors
      });
    }

    const data = validation.data;
    const db = await connectDB();

    await ensureIndexes(db);

    const registrations = db.collection(COLLECTION);
    const companies = db.collection("companies");
    const users = db.collection("users");

    // Check whether the subdomain is already assigned.
    const existingCompany = await companies.findOne({
      subdomain: data.subdomain
    });

    if (existingCompany) {
      return res.status(409).json({
        success: false,
        message: "This company subdomain is already in use."
      });
    }

    // Check whether the email already belongs to an account.
    const existingUser = await users.findOne({
      email: data.email
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists."
      });
    }

    // Avoid creating a second pending registration.
    const existingRegistration = await registrations.findOne({
      $or: [
        { email: data.email },
        { subdomain: data.subdomain }
      ]
    });

    if (existingRegistration) {
      const sameEmail =
        existingRegistration.email === data.email;

      return res.status(409).json({
        success: false,
        message: sameEmail
          ? "A registration already exists for this email. Please continue email verification."
          : "This company subdomain is already reserved."
      });
    }

    const now = new Date();

    const registration = {
      registrationId: randomUUID(),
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

    await registrations.insertOne(registration);

    return res.status(201).json({
      success: true,
      message: "Company registration submitted. Please verify your email.",
      data: {
        registrationId: registration.registrationId,
        email: registration.email,
        emailVerified: false,
        registrationStatus: registration.status,
        nextStep: "send_otp"
      }
    });

  } catch (error) {
    if (error instanceof SyntaxError) {
      return res.status(400).json({
        success: false,
        message: "Invalid request format."
      });
    }

    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This email or company subdomain is already registered."
      });
    }

    console.error("Company registration API error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to submit registration right now. Please try again later."
    });
  }
}
