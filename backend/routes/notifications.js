import express from "express";
import db from "../db.js";

const router = express.Router();

/* ===========================
   FETCH ALL NOTIFICATIONS (with suggestion + project info)
=========================== */
router.get("/", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT 
        n.id,
        n.title,
        n.type,
        n.recipient_type,
        n.user_id,
        n.project_id,
        n.suggestion,         
        n.date_created,
        p.title AS project_title,
        p.author AS project_author
      FROM notifications n
      LEFT JOIN projects p ON n.project_id = p.id
      ORDER BY n.date_created DESC
    `, [userId]);

    res.json(rows);
  } catch (err) {
    console.error("DB Error in GET /api/notifications:", err);
    res.status(500).json({ error: err.message });
  }
});

/* ===========================
   CREATE & DISTRIBUTE NOTIFICATION
=========================== */
router.post("/", async (req, res) => {
  let { title, type, recipient_type, user_id, project_id } = req.body;
  recipient_type = (!recipient_type || recipient_type === "null" || recipient_type === "undefined" || recipient_type.trim() === "") ? "student,faculty,admin" : recipient_type;

  try {

    if (!recipient_type || String(recipient_type).trim() === "") {
      recipient_type = "student,faculty,admin";
    } else if (Array.isArray(recipient_type)) {
      recipient_type = recipient_type.join(",");
    } else {
      recipient_type = String(recipient_type).trim();
    }

    // 1️⃣ Create the notification
    const [result] = await db.query(
      `INSERT INTO notifications (title, type, recipient_type, user_id, project_id, date_created)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [title, type, recipient_type, user_id, project_id]
    );

    const notification_id = result.insertId;

 
    const io = req.app.get("io");
    let totalRecipients = 0;

    
    const recipientTypes = recipient_type.split(",");

    for (const rType of recipientTypes) {
      
      const [recipients] = await db.query(
        "SELECT userId FROM users WHERE role = ?",
        [rType]
      );

      if (recipients.length === 0) continue;

      totalRecipients += recipients.length;

      // Insert into notification_status
      const values = recipients.map((r) => [notification_id, r.userId, 0, 0]);
      const sql = `
        INSERT INTO notification_status 
        (notification_id, user_id, is_read, is_deleted)
        VALUES ${values.map(() => "(?, ?, ?, ?)").join(",")}
      `;
      await db.query(sql, values.flat());

      // Emit real-time notification to each user room
      recipients.forEach((r) => {
        const room = `${rType}_${r.userId}`;
        io.to(room).emit("newNotification", { notification_id, recipient_id: r.userId });
      });

      // Emit system broadcast for this role
      io.to("system_broadcast").emit("newNotification", { notification_id, recipient_type: rType });
    }

    if (totalRecipients === 0) {
      return res.json({ message: `Notification created but no users found for roles: ${recipient_type}` });
    }

    res.json({
      id: notification_id,
      message: `Notification created and distributed to ${totalRecipients} users.`,
    });
  } catch (err) {
    console.error("DB Error in POST /api/notifications:", err);
    res.status(500).json({ error: "Failed to create or distribute notification." });
  }
});


router.post("/suggestion", async (req, res) => {
  try {
    const { title, suggestion, type, recipient_type, user_id, project_id } = req.body;

    // ✅ Insert suggestion notification into the database
    const insertQuery = `
      INSERT INTO notifications (title, suggestion, type, recipient_type, user_id, project_id, date_created)
      VALUES (?, ?, ?, ?, ?, ?, NOW())
    `;
    const [result] = await db.query(insertQuery, [
      title,
      suggestion,
      type,
      recipient_type,
      user_id,
      project_id,
    ]);

    const notification_id = result.insertId;
    const io = req.app.get("io");

   
    const [encoders] = await db.query("SELECT userId FROM users WHERE role = 'encoder'");

  
    encoders.forEach((e) => {
      io.to(`encoder_${e.userId}`).emit("newNotification", {
        notification_id,
        type: "suggestion",
        recipient_type: "encoder",
        project_id,
        message: title,
        suggestion,
        recipient_id: e.userId,
      });
    });


    if (encoders.length > 0) {
      const values = encoders.map((e) => [notification_id, e.userId, 0, 0]);
      const sql = `
        INSERT INTO notification_status 
        (notification_id, user_id, is_read, is_deleted)
        VALUES ${values.map(() => "(?, ?, ?, ?)").join(",")}
      `;
      await db.query(sql, values.flat());
    }

    res.status(201).json({
      message: `Suggestion sent successfully to ${encoders.length} encoder(s).`,
      id: notification_id,
    });
  } catch (error) {
    console.error("Error creating suggestion notification:", error);
    res.status(500).json({ message: "Error creating suggestion notification" });
  }
});


export default router;
