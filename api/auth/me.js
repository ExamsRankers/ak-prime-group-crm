import { authenticateRequest } from "../../lib/auth.js";
import { handleApiError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");

    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  res.setHeader("Cache-Control", "no-store");

  try {
    // Verify JWT and load current active user
    const user = await authenticateRequest(req);

    logger.info("User profile requested", {
      userId: user.id,
      role: user.role
    });

    return res.status(200).json({
      success: true,
      message: "User profile fetched successfully",
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          companyId: user.companyId
        }
      }
    });
  } catch (error) {
    return handleApiError(res, error);
  }
}
