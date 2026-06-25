import express from "express";
import db from "../db.js";

const router = express.Router();

const normalizeTitleForDuplicateCheck = (title) =>
  String(title || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[''`"]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Helper function to update FAISS index
async function updateFaissIndex(action, projectData) {
  try {
    const endpoint = action === 'add' ? 'faiss-add' 
                   : action === 'remove' ? 'faiss-remove' 
                   : 'faiss-update';
    
    const response = await fetch(`http://localhost:8000/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(projectData)
    });
    
    const result = await response.json();
    if (result.success) {
      console.log(`✅ FAISS ${action}: ${projectData.title || projectData.id}`);
    } else {
      console.error(`❌ FAISS ${action} failed:`, result.message);
    }
  } catch (err) {
    console.error(`❌ FAISS ${action} error:`, err.message);
  }
}



/* ===========================
   ADD PROJECT
=========================== */
router.post("/", async (req, res) => {
  try {
    const {
      title,
      author,
      research_type,
      program,
      published_date,
      keywords,
      abstract,
      rationale,
      objectives,
      scope,
      limitations,
      user_id,
      role,
    } = req.body;

    // Check for duplicate title across all programs
    if (title) {
      const trimmedTitle = title.trim();
      const normalizedTitle = normalizeTitleForDuplicateCheck(trimmedTitle);
      const [existingTitles] = await db.query(
        `SELECT id, title, program FROM projects WHERE title IS NOT NULL AND TRIM(title) != ''`
      );
      const duplicateTitle = existingTitles.find((project) =>
        normalizeTitleForDuplicateCheck(project.title) === normalizedTitle
      );

      if (duplicateTitle) {
        const duplicateProgram = duplicateTitle.program ? ` under ${duplicateTitle.program}` : "";
        return res.status(400).json({
          success: false,
          error: `${trimmedTitle} has already been added${duplicateProgram}. Please try again.`
        });
      }
    }

    // Get research_type_id from research_type name
    let research_type_id = null;
    if (research_type) {
      const [researchTypeRows] = await db.query(
        `SELECT id FROM research_type 
         WHERE LOWER(TRIM(type_name)) = LOWER(TRIM(?))`,
        [research_type]
      );

      if (researchTypeRows.length === 0) {
        return res.status(400).json({
          success: false,
          error: `Research type "${research_type}" not found. Please select a valid research type.`
        });
      }

      research_type_id = researchTypeRows[0].id;
    } else {
      return res.status(400).json({
        success: false,
        error: "Research type is required."
      });
    }
   
    // Validate program exists to satisfy FK constraint
    if (!program) {
      return res.status(400).json({
        success: false,
        error: "Program is required.",
      });
    }

    const [programRows] = await db.query(
      `SELECT program_name FROM programs WHERE LOWER(TRIM(program_name)) = LOWER(TRIM(?))`,
      [program]
    );

    if (programRows.length === 0) {
      return res.status(400).json({
        success: false,
        error: `Program "${program}" not found. Please select a valid program.`,
      });
    }
    const normalizedProgram = programRows[0].program_name;
   
    // Insert project with encoder_id and research_type_id
    const [result] = await db.query(
      `INSERT INTO projects 
       (encoder_id, title, author, research_type_id, program, published_date, keywords, abstract, rationale, objectives, scope, limitations) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user_id || null, // encoder_id - the user who added this project
        title,
        author || "",
        research_type_id,
        normalizedProgram,
        published_date || null,
        keywords || "",
        abstract || "",
        rationale || "",
        objectives || "",
        scope || "",
        limitations || "",
      ]
    );

    // Logging
    const performer = (role || "").toLowerCase() === "admin" ? "admin" : "encoder";
    const action = `New ${research_type} "${title}" added by ${performer}`;

    try {
      if (!user_id) {
        console.warn("Logging skipped: missing user_id", { action });
      } else {
        await db.query(
          `INSERT INTO account_logs SET user_id = ?, action = ?, details = ?`,
          [Number(user_id), action, null]
        );
      }
    } catch (logErr) {
      console.error("Logging failed:", logErr);
    }

    try {
      const io = req.app.get("io");
      if (io && role.toLowerCase() === "encoder") {
        const projectLabel = research_type.charAt(0).toUpperCase() + research_type.slice(1);
    
        
        const notifMsgForStudentsFaculty = `New title has been added, check this out!`;
        const [notifResult1] = await db.query(
          `INSERT INTO notifications (title, type, recipient_type, user_id, project_id, date_created)
           VALUES (?, ?, ?, ?, ?, NOW())`,
          [notifMsgForStudentsFaculty, research_type.toLowerCase(), "student,faculty", user_id, result.insertId]
        );
        const notification_id_1 = notifResult1.insertId;
    

        const [users1] = await db.query("SELECT userId, role FROM users WHERE role IN ('student', 'faculty')");
        if (users1.length > 0) {
          const values1 = users1.map(u => [notification_id_1, u.userId, false, false, false, false]);
          const sql1 = `INSERT INTO notification_status (notification_id, user_id, is_read, is_deleted, marked_read, marked_unread)
                        VALUES ${values1.map(() => "(?, ?, ?, ?, ?, ?)").join(",")}`;
          await db.query(sql1, values1.flat());
    
          users1.forEach(u =>
            io.to(`${u.role}_${u.userId}`).emit("newNotification", { notification_id: notification_id_1, recipient_id: u.userId })
          );
        }
    
       
        const notifMsgForAdmin = `Encoder just added a new title`;
        const [notifResult2] = await db.query(
          `INSERT INTO notifications (title, type, recipient_type, user_id, project_id, date_created)
           VALUES (?, ?, ?, ?, ?, NOW())`,
          [notifMsgForAdmin, research_type.toLowerCase(), "admin", user_id, result.insertId]
        );
        const notification_id_2 = notifResult2.insertId;
    
        const [admins] = await db.query("SELECT userId FROM users WHERE role = 'admin'");
        if (admins.length > 0) {
          const values2 = admins.map(a => [notification_id_2, a.userId, false, false, false, false]);
          const sql2 = `INSERT INTO notification_status (notification_id, user_id, is_read, is_deleted, marked_read, marked_unread)
                        VALUES ${values2.map(() => "(?, ?, ?, ?, ?, ?)").join(",")}`;
          await db.query(sql2, values2.flat());
    
          admins.forEach(a =>
            io.to(`admin_${a.userId}`).emit("newNotification", { notification_id: notification_id_2, recipient_id: a.userId })
          );
        }
      }
    } catch (err) {
      console.error("Failed to create notifications for encoder-added project:", err);
    }

    // Update FAISS index with new project
    updateFaissIndex('add', {
      id: result.insertId,
      title,
      keywords,
      program,
      abstract,
      objectives,
      scope,
      limitations
    });

    res.status(201).json({ message: "Project added successfully", id: result.insertId });
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).json({ 
      error: "Failed to add project",
      details: err.message 
    });
  }
});

/* ===========================
   FETCH PROJECTS
=========================== */
router.get("/", async (req, res) => {
  try {
    const type = req.query.type;
    if (!type) return res.status(400).json({ error: "Project type required" });

    const [rows] = await db.query(
      `SELECT p.*, 
              u.firstName as encoder_firstName, 
              u.lastName as encoder_lastName,
              u.username as encoder_username,
              rt.type_name as research_type
       FROM projects p
       LEFT JOIN users u ON p.encoder_id = u.userId
       LEFT JOIN research_type rt ON p.research_type_id = rt.id
       WHERE LOWER(TRIM(rt.type_name)) = LOWER(TRIM(?))
       ORDER BY p.system_entry_date DESC`,
      [type]
    );

    res.json(rows);
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).json({ error: "Failed to fetch projects" });
  }
});

/* ===========================
   FETCH ALL PROJECTS
=========================== */
router.get("/all", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT p.*, 
             u.firstName as encoder_firstName, 
             u.lastName as encoder_lastName,
             u.username as encoder_username,
             rt.type_name as research_type
      FROM projects p
      LEFT JOIN users u ON p.encoder_id = u.userId
      LEFT JOIN research_type rt ON p.research_type_id = rt.id
      ORDER BY p.system_entry_date DESC
    `);
    
    // Debug: Log first project to verify research_type is populated
    if (rows && rows.length > 0) {
      console.log('📊 Backend: First project data:', {
        id: rows[0].id,
        title: rows[0].title,
        research_type_id: rows[0].research_type_id,
        research_type: rows[0].research_type
      });
    }
    
    res.json(rows);
  } catch (err) {
    console.error("DB Error:", err);
    res.status(500).json({ error: "Failed to fetch all projects" });
  }
});

/* ===========================
   UPDATE PROJECT
=========================== */
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title = "",
      author = "",
      research_type = "",
      program = "",
      published_date,
      keywords = "",
      abstract = "",
      rationale = "",
      objectives = "",
      scope = "",
      limitations = "",
     
      user_id,
      role,
    } = req.body;

    // Get research_type_id from research_type name
    let research_type_id = null;
    if (research_type) {
      const [researchTypeRows] = await db.query(
        `SELECT id FROM research_type 
         WHERE LOWER(TRIM(type_name)) = LOWER(TRIM(?))`,
        [research_type]
      );

      if (researchTypeRows.length === 0) {
        return res.status(400).json({
          success: false,
          error: `Research type "${research_type}" not found. Please select a valid research type.`
        });
      }

      research_type_id = researchTypeRows[0].id;
    } else {
      return res.status(400).json({
        success: false,
        error: "Research type is required."
      });
    }

    // Validate program exists to satisfy FK constraint
    if (!program) {
      return res.status(400).json({
        success: false,
        error: "Program is required.",
      });
    }

    const [programRows] = await db.query(
      `SELECT program_name FROM programs WHERE LOWER(TRIM(program_name)) = LOWER(TRIM(?))`,
      [program]
    );

    if (programRows.length === 0) {
      return res.status(400).json({
        success: false,
        error: `Program "${program}" not found. Please select a valid program.`,
      });
    }

    const normalizedProgram = programRows[0].program_name;
    const safeDate = published_date && published_date !== "" ? published_date : null;

    await db.query(
      `UPDATE projects 
       SET title=?, author=?, research_type_id=?, program=?, published_date=?, keywords=?, abstract=?, rationale=?, objectives=?, scope=?, limitations=?
       WHERE id=?`,
      [title, author, research_type_id, normalizedProgram, safeDate, keywords, abstract, rationale, objectives, scope, limitations, id]
    );

    // Update FAISS index with updated project
    updateFaissIndex('update', {
      id: parseInt(id),
      title,
      keywords,
      program,
      abstract,
      objectives,
      scope,
      limitations
    });

    const performer = (role || "").toLowerCase() === "admin" ? "admin" : "encoder";
    
    try {
      const io = req.app.get("io");
      if (io) {
        // Skip sending notification to admins when admin edits
        if ((role || "").toLowerCase() === "admin") {
          console.log("Admin edited a project — skipping admin self-notification.");
          return res.json({ message: "Project updated successfully!" });
        }
    
        // Insert notification for encoders
        const notifTitle = `Encoder updated project "${title}"`;
        const [notifResult] = await db.query(
          `INSERT INTO notifications (title, type, recipient_type, user_id, project_id, date_created)
           VALUES (?, ?, ?, ?, ?, NOW())`,
          [notifTitle, research_type?.toLowerCase() || "", "encoder", user_id, id]
        );
    
        const notification_id = notifResult.insertId;
    
        // Get all encoders
        const [encoders] = await db.query("SELECT userId FROM users WHERE role = 'encoder'");
        if (encoders.length > 0) {
          const values = encoders.map(e => [notification_id, e.userId, false, false, false, false]);
          const sql = `INSERT INTO notification_status (notification_id, user_id, is_read, is_deleted, marked_read, marked_unread)
                       VALUES ${values.map(() => "(?, ?, ?, ?, ?, ?)").join(",")}`;
          await db.query(sql, values.flat());
    
          encoders.forEach(e =>
            io.to(`encoder_${e.userId}`).emit("newNotification", { notification_id, recipient_id: e.userId })
          );
        }
      }
    } catch (err) {
      console.error("Failed to create encoder update notification:", err);
    }

    res.json({ message: "Project updated successfully!" });
  } catch (err) {
    console.error("DB Error in PUT /:id:", err);
    res.status(500).json({ error: "Failed to update project", details: err.message });
  }
});

/* ===========================
   DELETE PROJECT
=========================== */
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    let { user_id, role } = req.body;

    user_id = Number(user_id) || null;
    const performer = (role || "").toLowerCase() === "admin" ? "admin" : "encoder";

    const [projectRows] = await db.query("SELECT * FROM projects WHERE id = ?", [id]);
    if (!projectRows.length) {
      return res.status(404).json({ error: "Project not found" });
    }

    const project = projectRows[0];
    await db.query("DELETE FROM projects WHERE id = ?", [id]);

    // Remove from FAISS index
    updateFaissIndex('remove', { id: parseInt(id) });

    const action = `"${project.title}" (${project.project_type?.charAt(0).toUpperCase() + project.project_type?.slice(1)}) was deleted by ${performer}`;

    try {
      if (!user_id) {
        console.warn("Logging skipped: missing user_id", { action });
      } else {
        await db.query(
          `INSERT INTO account_logs SET user_id = ?, action = ?, details = ?`,
          [Number(user_id), action, null]
        );
      }
    } catch (logErr) {
      console.error("Logging failed:", logErr);
    }

    res.json({ message: "Project deleted successfully!" });
  } catch (err) {
    console.error("DB Error in DELETE /:id:", err);
    res.status(500).json({ error: "Failed to delete project" });
  }
});
/* ===========================
   FETCH SINGLE PROJECT
=========================== */
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const [rows] = await db.query(`
      SELECT p.*, 
             u.firstName as encoder_firstName, 
             u.lastName as encoder_lastName,
             u.username as encoder_username
      FROM projects p
      LEFT JOIN users u ON p.encoder_id = u.userId
      WHERE p.id = ?
    `, [id]);

    if (!rows.length) {
      return res.status(404).json({ error: "Project not found" });
    }

    res.json(rows[0]);
  } catch (err) {
    console.error("DB Error in GET /:id:", err);
    res.status(500).json({ error: "Failed to fetch project" });
  }
});


export default router;
