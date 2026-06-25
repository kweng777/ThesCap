import express from "express";
import db from "../db.js";

const router = express.Router();

router.post("/", async (req, res) => {
  let { user_id, action, details, oldData = {}, newData = {}, role = "" } = req.body;

  if (!user_id || !action) {
    return res.status(400).json({ error: "user_id and action are required" });
  }

  try {
    // ✅ Prevent duplicate login entries
    if (action.toLowerCase() === "login") {
      const [lastLog] = await db.query(
        `SELECT action, timestamp 
         FROM account_logs 
         WHERE user_id = ? 
         ORDER BY timestamp DESC LIMIT 1`,
        [user_id]
      );
      if (lastLog.length && lastLog[0].action.toLowerCase() === "login") {
        const lastTime = new Date(lastLog[0].timestamp).getTime();
        const now = Date.now();
        if (now - lastTime < 5000) {
          return res.json({ message: "Duplicate login prevented" });
        }
      }
    }


    if (!details) {
      
      const lowerAction = action.toLowerCase();

      
      if (lowerAction.includes("add") || lowerAction.includes("new")) {
        if (newData?.title && newData?.project_type) {
          details = `New title named "${newData.title}" has been added to ${capitalize(newData.project_type)}.`;
        }
      }


      else if (lowerAction.includes("edit") || lowerAction.includes("update")) {
        const fieldChanges = [];

        
        if (oldData.title && newData.title && oldData.title !== newData.title) {
          fieldChanges.push(`Changes applied to "${oldData.title}" to "${newData.title}".`);
        }

        
        if (oldData.author && newData.author && oldData.author !== newData.author) {
          fieldChanges.push(`Changes applied to author "${oldData.author}" to "${newData.author}".`);
        }

        
        if (oldData.published_date && newData.published_date && oldData.published_date !== newData.published_date) {
          fieldChanges.push(`Changes applied to published date "${oldData.published_date}" to "${newData.published_date}".`);
        }

       
        if (oldData.program && newData.program && oldData.program !== newData.program) {
          fieldChanges.push(`Changes applied to program "${oldData.program}" to "${newData.program}".`);
        }

        
        if (oldData.keywords && newData.keywords && oldData.keywords !== newData.keywords) {
          fieldChanges.push(`Changes applied to keywords "${oldData.keywords}" to "${newData.keywords}".`);
        }

       
        ["abstract", "objectives", "scope", "limitation"].forEach((field) => {
          if (oldData[field] && newData[field] && oldData[field] !== newData[field]) {
            fieldChanges.push(`${capitalize(field)} was updated.`);
          }
        });

        
        details = fieldChanges.join(" ");
      }
    }

    await db.query(
      `INSERT INTO account_logs (user_id, action, details)
       VALUES (?, ?, ?)`,
      [user_id, action, details || null]
    );

    res.json({ message: "Account log added successfully" });
  } catch (err) {
    console.error("Error adding account log:", err);
    res.status(500).json({ error: "Failed to add account log" });
  }
});

// Helper function
function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

router.get("/", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT 
        a.log_id,
        a.user_id,
        CONCAT(u.firstName, ' ', u.lastName) AS full_name,
        u.role,
        a.action,
        a.details,
        a.timestamp
      FROM account_logs a
      JOIN users u ON a.user_id = u.userId
      ORDER BY a.timestamp DESC
    `);
    res.json(rows);
  } catch (err) {
    console.error("Error fetching account logs:", err);
    res.status(500).json({ error: "Failed to fetch account logs" });
  }
});

router.get("/user/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await db.query(`
      SELECT 
        a.log_id,
        a.user_id,
        a.action,
        a.details,
        a.timestamp
      FROM account_logs a
      WHERE a.user_id = ?
      ORDER BY a.timestamp DESC
    `, [id]);
    res.json(rows);
  } catch (err) {
    console.error("Error fetching user logs:", err);
    res.status(500).json({ error: "Failed to fetch user logs" });
  }
});

router.delete("/:log_id", async (req, res) => {
  const { log_id } = req.params;
  try {
    await db.query(`DELETE FROM account_logs WHERE log_id = ?`, [log_id]);
    res.json({ message: "Log deleted successfully" });
  } catch (err) {
    console.error("Error deleting log:", err);
    res.status(500).json({ error: "Failed to delete log" });
  }
});

export default router;
