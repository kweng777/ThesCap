// controllers/authLogin.js
import db from "../db.js";
import jwt from "jsonwebtoken";
import { verifyPassword, isHashed } from "../utils/passwordUtils.js";

const JWT_SECRET = process.env.JWT_SECRET || "supersecretkey";

export const unifiedLogin = async (req, res) => {
  const { username, password } = req.body;

  try {
    const [rows] = await db.query("SELECT * FROM users WHERE username = ?", [username]);
    if (rows.length === 0) {
      return res.status(400).json({ error: "Invalid username or password" });
    }

    const user = rows[0];

    // Verify password against hash_password column
    let passwordValid = false;
    
    if (user.hash_password) {
      // Password is hashed, use bcrypt verification
      passwordValid = await verifyPassword(password, user.hash_password);
    } else if (user.password) {
      // Legacy: check old password column (for migration period)
      if (isHashed(user.password)) {
        passwordValid = await verifyPassword(password, user.password);
      } else {
        passwordValid = password === user.password;
      }
    } else {
      passwordValid = false;
    }

    if (!passwordValid) {
      return res.status(400).json({ error: "Invalid username or password" });
    }

    // Check account status - only allow login if status is "approved"
    // For students and faculty, they must be approved to login
    if (user.role === "student" || user.role === "faculty") {
      if (!user.status || user.status === "pending") {
        return res.status(403).json({ 
          error: "Your account is pending approval. Please wait for admin approval before logging in." 
        });
      } else if (user.status === "rejected" || user.status === "declined") {
        return res.status(403).json({ 
          error: "Your account has been declined. Please contact the administrator for assistance." 
        });
      } else if (user.status !== "approved") {
        return res.status(403).json({ 
          error: "Your account is not approved. Please contact the administrator for assistance." 
        });
      }
    }
    
    // Note: Admin and encoder roles don't have status checks (they're always allowed to login)

    const token = jwt.sign(
      { userId: user.userId, username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: "1h" }
    );

    // ✅ Only "logged in" should be recorded
    await db.query(
      `INSERT INTO account_logs (user_id, action, details)
       VALUES (?, ?, ?)`,
      [user.userId, "login", "logged in"]
    );

    res.json({
      message: "Login successful",
      token,
      role: user.role,
      user: {
        userId: user.userId,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
    });
  } catch (err) {
    console.error("❌ Login error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
};
