import { connectDB } from "../lib/mongodb.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  try {
    const db = await connectDB();

    // Verify database connection
    await db.command({ ping: 1 });

    return res.status(200).json({
      success: true,
      app: "PRIME CRM",
      api: "online",
      database: "connected",
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error("Health check failed:", error.message);

    return res.status(503).json({
      success: false,
      app: "PRIME CRM",
      api: "online",
      database: "disconnected",
      message: "Database connection failed"
    });
  }
}
