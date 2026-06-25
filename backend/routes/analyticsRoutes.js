// routes/analyticsRoutes.js
import express from "express";
import db from "../db.js";

const router = express.Router();

router.get("/program-usage", async (req, res) => {
  try {
    const role = req.query.role; // 'student', 'faculty', or 'all'
    
    // Only count actual login actions from students and faculty
    // Exclude encoder actions like "New Capstone..." or "New Thesis..." which don't match 'login'
    // Count distinct users per program who have logged in
    let query = `
      SELECT 
        u.program,
        LOWER(u.role) AS role,
        COUNT(DISTINCT al.user_id) AS count
      FROM account_logs al
      INNER JOIN users u ON u.userId = al.user_id
      WHERE (
        LOWER(TRIM(al.action)) = 'login' 
        OR LOWER(TRIM(al.action)) = 'logged in'
      )
        AND u.program IS NOT NULL
        AND u.program != ''
        AND u.program != 'NULL'
        AND LOWER(u.role) IN ('student', 'faculty')
    `;
    
    const params = [];
    
    // Filter by role if provided and not 'all'
    if (role && role !== 'all') {
      query += ` AND LOWER(u.role) = ?`;
      params.push(role.toLowerCase());
    }
    
    query += ` GROUP BY u.program, u.role ORDER BY u.program, u.role`;
    
    const [rows] = await db.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error("💥 Error fetching program usage:", err);
    res.status(500).json([]);
  }
});

export default router;
