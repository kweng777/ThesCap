// controllers/authForgotPassword.js
import db from "../db.js";
import crypto from "crypto";
import { hashPassword } from "../utils/passwordUtils.js";
import { sendPasswordResetEmail } from "../utils/emailService.js";

export const forgotPassword = async (req, res) => {
  const { email, username } = req.body;

  try {
    // Find user by email or username
    let user;
    if (email) {
      const [users] = await db.query(
        "SELECT * FROM users WHERE email = ? OR studentEmail = ?",
        [email, email]
      );
      user = users[0];
    } else if (username) {
      const [users] = await db.query(
        "SELECT * FROM users WHERE username = ?",
        [username]
      );
      user = users[0];
    } else {
      return res.status(400).json({ error: "Email or username is required" });
    }

    // If user doesn't exist, still return success (security best practice)
    if (!user) {
      return res.json({
        message: "If an account exists with that email/username, password reset instructions have been sent."
      });
    }

    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetTokenExpiry = new Date(Date.now() + 3600000); // 1 hour from now

    // Save reset token to database
    await db.query(
      "UPDATE users SET resetToken = ?, resetTokenExpiry = ? WHERE userId = ?",
      [resetToken, resetTokenExpiry, user.userId]
    );

    // Determine which email to use
    const userEmail = user.email || user.studentEmail;

    if (!userEmail) {
      console.error(`❌ User ${user.username} (ID: ${user.userId}) does not have an email address`);
      return res.status(400).json({
        error: "User account does not have an email address. Please contact administrator."
      });
    }

    console.log(`🔍 Found user: ${user.firstName} ${user.lastName} (${user.username})`);
    console.log(`📧 Sending password reset email to: ${userEmail}`);

    // Send password reset email
    const emailResult = await sendPasswordResetEmail(
      userEmail,
      user.firstName,
      user.lastName,
      resetToken
    );

    if (!emailResult.success) {
      console.error("Failed to send password reset email:", emailResult.error);
      return res.status(500).json({
        error: "Failed to send password reset email. Please try again later."
      });
    }

    res.json({
      message: "Password reset instructions have been sent to your email."
    });
  } catch (err) {
    console.error("Error in forgot password:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const resetPassword = async (req, res) => {
  const { token, newPassword } = req.body;

  if (!token || !newPassword) {
    return res.status(400).json({ error: "Token and new password are required" });
  }

  try {
    // Find user with valid reset token
    const [users] = await db.query(
      "SELECT * FROM users WHERE resetToken = ? AND resetTokenExpiry > NOW()",
      [token]
    );

    if (users.length === 0) {
      return res.status(400).json({ error: "Invalid or expired reset token" });
    }

    const user = users[0];

    // Hash the new password
    const hashedPassword = await hashPassword(newPassword);

    // Update password and clear reset token
    await db.query(
      "UPDATE users SET plaintext_password = ?, hash_password = ?, resetToken = NULL, resetTokenExpiry = NULL WHERE userId = ?",
      [newPassword, hashedPassword, user.userId]
    );

    // Log password reset
    await db.query(
      `INSERT INTO account_logs (user_id, action, details)
       VALUES (?, ?, ?)`,
      [user.userId, "Password Reset", `${user.role} (${user.firstName} ${user.lastName}) reset their password via forgot password.`]
    );

    res.json({ message: "Password has been reset successfully. You can now login with your new password." });
  } catch (err) {
    console.error("Error resetting password:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

