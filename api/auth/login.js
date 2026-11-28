import { connectDB } from "../../lib/mongodb.js";
import { loginSchema } from "../../lib/validation.js";
import { verifyPassword } from "../../lib/password.js";
import { createAccessToken } from "../../lib/jwt.js";
import { logger } from "../../lib/logger.js";

export default async function handler(req, res) {
  // Only POST requests are allowed
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");

    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  // Prevent login response from being cached
  res.setHeader("Cache-Control", "no-store");

  try {
    // Validate request body
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email and password",
        errors: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message
        }))
      });
    }

    const { email, password } = validation.data;

    // Connect to MongoDB
    const db = await connectDB();

    // Find user by email
    const user = await db.collection("users").findOne({
      email: email.toLowerCase()
    });

    // Keep the error generic to avoid revealing registered emails
    if (!user || !user.passwordHash) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password"
      });
    }

    // Verify password
    const passwordCorrect = await verifyPassword(
      password,
      user.passwordHash
    );

    if (!passwordCorrect) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password"
      });
    }

    // Check account status
    if (user.status !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your account is inactive. Please contact your administrator."
      });
    }

    // Create JWT access token
    const accessToken = await createAccessToken(user);

    // Update last login timestamp
    await db.collection("users").updateOne(
      { _id: user._id },
      {
        $set: {
          lastLoginAt: new Date(),
          updatedAt: new Date()
        }
      }
    );

    logger.info("User login successful", {
      userId: user._id.toString(),
      role: user.role
    });

    // Return token and safe user information
    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: {
        accessToken,
        tokenType: "Bearer",
        expiresIn: process.env.JWT_EXPIRES_IN || "1d",
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          companyId: user.companyId
            ? String(user.companyId)
            : null
        }
      }
    });
  } catch (error) {
    logger.error("Login API failed", error);

    return res.status(500).json({
      success: false,
      message: "Unable to login right now. Please try again later."
    });
  }
}
