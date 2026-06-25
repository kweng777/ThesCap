import express from "express";
import db from "../db.js";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

// Helper function to map role to number
function getRoleNumber(role) {
  const roleMap = {
    student: 1,
    faculty: 2,
    admin: 3,
    encoder: 4
  };
  return roleMap[role?.toLowerCase()] || 0;
}

// Delete notification (sets is_deleted to role number instead of actual deletion)
router.delete("/:id", verifyToken, async (req, res) => {
  try {
    const roleNumber = getRoleNumber(req.user?.role);
    if (roleNumber === 0) {
      return res.status(400).json({ error: "Invalid user role" });
    }

    const [result] = await db.query(
      "UPDATE notification_status SET is_deleted = ? WHERE id = ?",
      [roleNumber, req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Notification not found" });
    }

    res.json({ message: "Notification deleted successfully!" });
  } catch (err) {
    console.error("DB Error in DELETE /api/status/:id:", err);
    res.status(500).json({ error: "Failed to delete notification." });
  }
});

// Get status by user
router.get("/:userId", async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT 
          ns.id,
          ns.is_read,
          ns.is_deleted,
          n.notification_id,
          n.title,
          n.type,
          n.suggestion,
          n.date_created,
          n.project_id
       FROM notification_status ns
       JOIN notifications n 
         ON ns.notification_id = n.notification_id
       WHERE ns.user_id = ? AND (ns.is_deleted = 0 OR ns.is_deleted IS NULL)
       ORDER BY n.date_created DESC`,
      [req.params.userId]
    );

    res.json(rows);
  } catch (err) {
    console.error("DB Error in GET /api/status/:userId:", err);
    res.status(500).json({ error: err.message });
  }
});

// Mark notification as read (sets is_read to role number)
router.put("/:id/read", verifyToken, async (req, res) => {
  try {
    const roleNumber = getRoleNumber(req.user?.role);
    if (roleNumber === 0) {
      return res.status(400).json({ error: "Invalid user role" });
    }

    await db.query(
      "UPDATE notification_status SET is_read = ? WHERE id = ?",
      [roleNumber, req.params.id]
    );
    res.json({ message: "Notification marked as read" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
