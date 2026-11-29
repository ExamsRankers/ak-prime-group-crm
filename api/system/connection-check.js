import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";

function send(res, status, success, message, data = null) {
  return res.status(status).json({
    success,
    message,
    ...(data ? { data } : {})
  });
}

function isConfigured(name) {
  return Boolean(process.env[name]?.trim());
}

async function checkMongoDB() {
  const started = Date.now();

  try {
    const db = await connectDB();
    await db.command({ ping: 1 });

    return {
      status: "connected",
      responseTime: Date.now() - started,
      database: db.databaseName
    };
  } catch (error) {
    console.error("MongoDB connection check failed:", error);

    return {
      status: "disconnected",
      error: "Database connection failed"
    };
  }
}

async function checkCollection(db, collectionName) {
  try {
    await db.collection(collectionName).estimatedDocumentCount();

    return {
      status: "connected",
      collection: collectionName
    };
  } catch {
    return {
      status: "error",
      collection: collectionName
    };
  }
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return send(res, 405, false, "Method not allowed");
  }

  try {
    const authResult = await authenticateRequest(req);

    if (!authResult) {
      return;
    }

    if (req.user?.role !== "super_admin") {
      return send(res, 403, false, "Super Admin access required");
    }

    const mongo = await checkMongoDB();

    const environment = {
      mongodbUri: isConfigured("MONGODB_URI"),
      mongodbDatabase: isConfigured("MONGODB_DB_NAME"),
      jwtSecret: isConfigured("JWT_SECRET"),
      appUrl: isConfigured("APP_URL"),
      resendApiKey: isConfigured("RESEND_API_KEY"),
      superAdminEmail: isConfigured("SUPER_ADMIN_EMAIL")
    };

    const checks = {
      mongodb: mongo,
      environment
    };

    if (mongo.status === "connected") {
      const db = await connectDB();

      const collections = [
        "companies",
        "users",
        "company_registrations",
        "email_verification_otps",
        "calling_devices",
        "leads",
        "call_logs",
        "plans",
        "subscriptions"
      ];

      checks.collections = {};

      for (const name of collections) {
        checks.collections[name] = await checkCollection(
          db,
          name
        );
      }
    }

    const configuredCount = Object.values(environment)
      .filter(Boolean).length;

    const totalCount = Object.keys(environment).length;

    const overallStatus =
      mongo.status === "connected" &&
      configuredCount === totalCount
        ? "healthy"
        : "warning";

    return send(res, 200, true, "Connection diagnostics completed", {
      overallStatus,
      checkedAt: new Date().toISOString(),
      environment: checks.environment,
      mongodb: checks.mongodb,
      collections: checks.collections || {},
      configurationSummary: {
        configured: configuredCount,
        total: totalCount
      }
    });

  } catch (error) {
    console.error("System connection check failed:", error);

    return send(
      res,
      500,
      false,
      "Unable to complete system diagnostics"
    );
  }
}
