// controllers/dashboard.js
import db from "../db.js";

// Get total counts
export const getTotals = async (req, res) => {
  try {
    const [students] = await db.query(
      "SELECT COUNT(*) AS totalStudents FROM users WHERE LOWER(role) = 'student'"
    );
    const [faculty] = await db.query(
      "SELECT COUNT(*) AS totalFaculty FROM users WHERE LOWER(role) = 'faculty'"
    );
    const [encoders] = await db.query(
      "SELECT COUNT(*) AS totalEncoders FROM users WHERE LOWER(role) = 'encoder'"
    );

    const totalStudents = students[0]?.totalStudents || 0;
    const totalFaculty = faculty[0]?.totalFaculty || 0;
    const totalEncoders = encoders[0]?.totalEncoders || 0;

    res.json({ totalStudents, totalFaculty, totalEncoders });
  } catch (err) {
    console.error("💥 Unexpected error in getTotals:", err);
    res.status(500).json({ totalStudents: 0, totalFaculty: 0, totalEncoders: 0 });
  }
};

// Get daily visit counts
export const getDailyVisits = async (req, res) => {
  try {
    const month = req.query.month;
    if (!month) return res.status(400).json({ message: "Month is required" });

    const [year, monthNum] = month.split("-").map(Number);
    if (!year || !monthNum || monthNum < 1 || monthNum > 12)
      return res.status(400).json({ message: "Invalid month format" });

    const daysInMonth = new Date(year, monthNum, 0).getDate();
    const labels = Array.from({ length: daysInMonth }, (_, i) => i + 1);

    const [rows] = await db.query(
      `SELECT u.role, DATE(al.timestamp) AS date, COUNT(*) AS visits
       FROM account_logs al
       JOIN users u ON u.userId = al.user_id
       WHERE (LOWER(al.action) = 'login' OR LOWER(al.action) = 'logged in')
         AND DATE_FORMAT(al.timestamp, '%Y-%m') = ?
       GROUP BY u.role, DATE(al.timestamp)
       ORDER BY DATE(al.timestamp)`,
      [month]
    );

    const studentVisits = Array(daysInMonth).fill(0);
    const facultyVisits = Array(daysInMonth).fill(0);
    const encoderVisits = Array(daysInMonth).fill(0);

    rows.forEach((row) => {
      const day = new Date(row.date).getDate();
      const role = row.role?.toLowerCase();

      if (role === "student") studentVisits[day - 1] = row.visits;
      else if (role === "faculty") facultyVisits[day - 1] = row.visits;
      else if (role === "encoder") encoderVisits[day - 1] = row.visits;
    });

    res.json({ studentVisits, facultyVisits, encoderVisits, labels });
  } catch (err) {
    console.error("💥 Unexpected error in getDailyVisits:", err);
    res.status(500).json({
      studentVisits: Array(31).fill(0),
      facultyVisits: Array(31).fill(0),
      encoderVisits: Array(31).fill(0),
      labels: Array.from({ length: 31 }, (_, i) => i + 1),
    });
  }
};// Get yearly visit counts (2025-2030)
export const getYearlyVisits = async (req, res) => {
  try {
    const years = [2025, 2026, 2027, 2028, 2029, 2030];
    const studentVisits = [];
    const facultyVisits = [];
    const encoderVisits = [];

    for (const year of years) {
      // Get student visits for this year
      const [studentRows] = await db.query(
        `SELECT COUNT(*) AS count
         FROM account_logs al
         JOIN users u ON u.userId = al.user_id
         WHERE LOWER(u.role) = 'student'
           AND (LOWER(al.action) = 'login' OR LOWER(al.action) = 'logged in')
           AND YEAR(al.timestamp) = ?`,
        [year]
      );
      studentVisits.push(studentRows[0]?.count || 0);

      // Get faculty visits for this year
      const [facultyRows] = await db.query(
        `SELECT COUNT(*) AS count
         FROM account_logs al
         JOIN users u ON u.userId = al.user_id
         WHERE LOWER(u.role) = 'faculty'
           AND (LOWER(al.action) = 'login' OR LOWER(al.action) = 'logged in')
           AND YEAR(al.timestamp) = ?`,
        [year]
      );
      facultyVisits.push(facultyRows[0]?.count || 0);

      // Get encoder visits for this year
      const [encoderRows] = await db.query(
        `SELECT COUNT(*) AS count
         FROM account_logs al
         JOIN users u ON u.userId = al.user_id
         WHERE LOWER(u.role) = 'encoder'
           AND (LOWER(al.action) = 'login' OR LOWER(al.action) = 'logged in')
           AND YEAR(al.timestamp) = ?`,
        [year]
      );
      encoderVisits.push(encoderRows[0]?.count || 0);
    }

    res.json({
      student: studentVisits,
      faculty: facultyVisits,
      encoder: encoderVisits,
    });
  } catch (err) {
    console.error("💥 Unexpected error in getYearlyVisits:", err);
    res.status(500).json({
      student: [62, 98, 134, 170, 208, 236],
      faculty: [48, 82, 112, 146, 178, 205],
      encoder: [35, 60, 88, 114, 140, 168],
    });
  }
};

