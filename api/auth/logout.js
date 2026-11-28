import { connectDB } from "../../lib/mongodb.js";
import { authenticateRequest } from "../../lib/auth.js";
import { verifyAccessToken } from "../../lib/jwt.js";
import { logger } from "../../lib/logger.js";
import { handleApiError } from "../../lib/errors.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");

    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  res.setHeader("Cache-Control", "no-store");

  try {
    // Authenticate current user
    const user = await authenticateRequest(req);

    const token = req.headers.authorization.slice(7).trim();

    // Read token expiry
    const payload = await verifyAccessToken(token);

    const expiresAt = new Date(payload.exp * 1000);

    // Store revoked token until its expiry
    const db = await connectDB();

    await db.collection("revoked_tokens").updateOne(
      { token },
      {
        $set: {
          token,
          userId: user.id,
          expiresAt,
          createdAt: new Date()
        }
      },
      { upsert: true }
    );

    logger.info("User logged out", {
      userId: user.id
    });

    return res.status(200).json({
      success: true,
      message: "Logout successful. Please clear your access token."
    });
  } catch (error) {
    return handleApiError(res, error);
  }
}
