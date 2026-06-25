// controllers/unifiedLogout.js
import db from "../db.js";

export const unifiedLogout = async (req, res) => {
  const { userId } = req.body;

  try {
    await db.query(
      `INSERT INTO account_logs (user_id, action, details)
       VALUES (?, ?, ?)`,
      [userId, "logout", "logged out"]
    );

    res.json({ message: "Logout successful" });
  } catch (err) {
    console.error("Error logging logout action:", err);
    res.status(500).json({ error: "Logout failed" });
  }
};
