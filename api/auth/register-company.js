import { randomUUID } from "node:crypto";
import { connectDB } from "../../lib/mongodb.js";
import { companySchema, validateData } from "../../lib/validation.js";

const COLLECTION = "company_registrations";

async function ensureIndexes(db) {
  if (!globalThis.__primeRegistrationIndexes) {
    globalThis.__primeRegistrationIndexes = db
      .collection(COLLECTION)
      .createIndex(
        { email: 1 },
        { unique: true, name: "unique_registration_email" }
      )
      .then(() =>
        db.collection(COLLECTION).createIndex(
          { subdomain: 1 },
          { unique: true, name: "unique_registration_subdomain" }
        )
      )
      .catch((error) => {
        globalThis.__primeRegistrationIndexes = null;
        throw error;
      });
  }

  await globalThis.__primeRegistrationIndexes;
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
        message: "Please correct the registration details.",
        errors: validation.errors
      });
    }

    const {
      companyName,
      ownerName,
      email,
      phone,
      subdomain
    } = validation.data;

    const db = await connectDB();

    await ensureIndexes(db);

    // Prevent registration with an existing company ID.
    const existingCompany = await db.collection("companies").findOne({
      subdomain
    });

    if (existingCompany) {
      return res.status(409).json({
        success: false,
        message: "This company ID is already in use. Please choose another."
      });
    }

    // Prevent registration with an email already assigned to a user.
    const existingUser = await db.collection("users").findOne({
      email
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists. Please sign in."
      });
    }

    const registrationId = randomUUID();
    const now = new Date();

    const registration = {
      registrationId,
      companyName,
      ownerName,
      email,
      phone,
      subdomain,
      status: "pending_review",
      source: "website",
      createdAt: now,
      updatedAt: now
    };

    await db.collection(COLLECTION).insertOne(registration);

    return res.status(201).json({
      success: true,
      message: "Company registration request submitted successfully. Your request is pending review.",
      data: {
        registrationId,
        status: "pending_review",
        message: "Your registration request has been received. Account access will be available after verification and approval."
      }
    });

  } catch (error) {
    // MongoDB duplicate-key protection for concurrent requests.
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This email or company ID is already registered."
      });
    }

    console.error("Company registration error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to submit registration right now. Please try again later."
    });
  }
}
