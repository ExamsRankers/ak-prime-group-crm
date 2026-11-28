import { createHash } from "node:crypto";
import { connectDB } from "../../lib/mongodb.js";
import { hashPassword } from "../../lib/password.js";
import { emailSchema } from "../../lib/validation.js";

const TOKEN_COLLECTION = "password_reset_tokens";
const USERS_COLLECTION = "users";

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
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

    const token = body?.token;
    const newPassword = body?.newPassword;

    if (!emailResult.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid reset request."
      });
    }

    if (
      typeof token !== "string" ||
      !/^[a-f0-9]{64}$/i.test(token)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset link. Please request a new one."
      });
    }

    if (
      typeof newPassword !== "string" ||
      newPassword.length < 8 ||
      newPassword.length > 128
    ) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 128 characters."
      });
    }

    const email = emailResult.data;
    const tokenHash = hashToken(token);
    const now = new Date();

    const db = await connectDB();

    const tokenCollection = db.collection(TOKEN_COLLECTION);
    const usersCollection = db.collection(USERS_COLLECTION);

    // Prepare the password hash before claiming the one-time token.
    const passwordHash = await hashPassword(newPassword);

    // Atomically claim the token. Concurrent requests cannot reuse it.
    const resetRecord = await tokenCollection.findOneAndUpdate(
      {
        tokenHash,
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

    if (!resetRecord) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset link. Please request a new one."
      });
    }

    // Confirm that the reset token belongs to this active user.
    const userUpdate = await usersCollection.updateOne(
      {
        _id: resetRecord.userId,
        email,
        status: "active"
      },
      {
        $set: {
          passwordHash,
          passwordChangedAt: now,
          updatedAt: now
        }
      }
    );

    if (userUpdate.matchedCount !== 1) {
      console.error(
        "Password reset user mismatch:",
        resetRecord.resetId
      );

      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset link. Please request a new one."
      });
    }

    // Remove any other unused reset links belonging to this user.
    await tokenCollection.deleteMany({
      userId: resetRecord.userId,
      usedAt: null
    });

    return res.status(200).json({
      success: true,
      message: "Password updated successfully. You can now sign in."
    });

  } catch (error) {
    if (error instanceof SyntaxError) {
      return res.status(400).json({
        success: false,
        message: "Invalid request format."
      });
    }

    console.error("Reset password API error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to reset password. Please try again later."
    });
  }
}
