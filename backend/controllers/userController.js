// controllers/userController.js 
import db from "../db.js";
import multer from "multer";
import path from "path";
import fs from "fs";
import { hashPassword } from "../utils/passwordUtils.js";
import { sendStudentApprovalEmail, sendFacultyApprovalEmail, sendStudentDeclineEmail, sendFacultyDeclineEmail } from "../utils/emailService.js";


/** ✅ Get all users (for admin manage users - shows hash_password) */
export const getAllUsers = async (req, res) => {
  try {
    // For admin manage users: return hash_password (not plaintext_password)
    const [rows] = await db.query(`
      SELECT userId, firstName, lastName, username, email, studentEmail, encoderId, studentId, program, 
             role, profile_pic, status, hash_password as password
      FROM users
    `);
    res.json(rows);
  } catch (err) {
    console.error("Error fetching users:", err);
    res.status(500).json({ error: err.message });
  }
};

/** ✅ Get user profile (for my profile pages - shows plaintext_password) */
export const getUserProfile = async (req, res) => {
  try {
    const { id } = req.params;
    
    // For profile pages: return plaintext_password
    const [rows] = await db.query(`
      SELECT userId, firstName, lastName, username, email, studentEmail, encoderId, studentId, program, 
             role, profile_pic, plaintext_password as password
      FROM users
      WHERE userId = ?
    `, [id]);
    
    if (rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }
    
    res.json(rows[0]);
  } catch (err) {
    console.error("Error fetching user profile:", err);
    res.status(500).json({ error: err.message });
  }
};

/** ✅ Add a new user */
export const addUser = async (req, res) => {
  const {
    firstName,
    lastName,
    username,
    email,
    encoderId,
    studentId,
    program,
    password,
    role,
    profile_pic
  } = req.body;

  try {
    // Hash password before storing
    const hashedPassword = await hashPassword(password);

    const [result] = await db.query(
      `INSERT INTO users 
        (firstName, lastName, username, email, encoderId, studentId, program, plaintext_password, hash_password, role, profile_pic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [firstName, lastName, username, email, encoderId, studentId, program, password, hashedPassword, role, profile_pic]
    );

    // ✅ Log the account creation
    await db.query(
      `INSERT INTO account_logs (user_id, action, details)
       VALUES (?, ?, ?)`,
      [result.insertId, "Account Created", `${role} (${firstName} ${lastName}) account created.`]
    );

    res.json({ message: "User added and logged successfully." });
  } catch (err) {
    console.error("Error adding user:", err);
    res.status(500).json({ error: err.message });
  }
};

/** ✅ Update user profile */
export const updateUserProfile = async (req, res) => {
  const { id } = req.params;
  const {
    firstName,
    lastName,
    email,
    studentEmail,
    program,
    profile_pic,
    username,
    password,
    role,
    studentId,
    encoderId,
    status
  } = req.body;

  try {
    // Fetch current data to avoid overwriting with null
    const [existing] = await db.query(`SELECT * FROM users WHERE userId=?`, [id]);
    if (existing.length === 0) {
      return res.status(404).json({ error: "User not found." });
    }
    const current = existing[0];

    // Use role from request body if provided, otherwise use current role from database
    // Normalize role to lowercase for comparison (case-insensitive)
    const userRole = (role || current.role || "").toString().toLowerCase().trim();

    // Debug logging
    console.log("Update user profile - userId:", id, "role from body:", role, "current.role:", current.role, "userRole:", userRole);

    // Validate that we have a role
    if (!userRole) {
      console.error("No role found - current user:", JSON.stringify(current, null, 2));
      return res.status(400).json({ error: "User role is missing. Cannot proceed with update." });
    }

    // Determine which ID field to use based on the user's role
    // Only update idField if we're actually changing the ID value
    let idField = null, idValue = null;
    
    if (userRole === "student") {
      // Only set idField/idValue if studentId is being changed
      if (studentId !== undefined && studentId !== current.studentId) {
        idField = "studentId";
        idValue = studentId;
      }
    } else if (userRole === "faculty") {
      // Only set idField/idValue if email is being changed
      if (email !== undefined && email !== current.email) {
        idField = "email";
        idValue = email;
      }
    } else if (userRole === "encoder") {
      // Only set idField/idValue if encoderId is being changed
      if (encoderId !== undefined && encoderId !== current.encoderId) {
        idField = "encoderId";
        idValue = encoderId;
      }
    } else if (userRole === "admin") {
      // Admin does not need any idField
      idField = null;
      idValue = null;
    } else {
      console.error("Invalid role detected - userRole:", userRole, "current user:", JSON.stringify(current, null, 2));
      return res.status(400).json({ error: `Invalid role for update. Role provided: '${role || 'none'}', Current role in DB: '${current.role || 'none'}', Resolved role: '${userRole}'` });
    }

    // Remove old profile pic if profile_pic is null
    if (profile_pic === null && current.profile_pic) {
      const oldPath = path.join("backend", current.profile_pic);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    // Build query dynamically
    let updateQuery = `
      UPDATE users 
      SET firstName=?, lastName=?, email=?, studentEmail=?, program=?, profile_pic=?, username=?, plaintext_password=?, hash_password=?`;

    // Handle password update: store both plain text and hash
    let plaintextPassword = current.plaintext_password || '';
    let hashedPassword = current.hash_password || '';
    
    // If password is provided and different from current, update both columns
    if (password) {
      const currentPlaintext = current.plaintext_password || '';
      if (password !== currentPlaintext) {
        // New password provided, hash it and store both
        plaintextPassword = password;
        hashedPassword = await hashPassword(password);
      } else {
        // Password unchanged, keep existing values
        plaintextPassword = currentPlaintext;
        hashedPassword = current.hash_password || '';
      }
    } else {
      // No password provided, keep existing values
      plaintextPassword = current.plaintext_password || '';
      hashedPassword = current.hash_password || '';
    }

    const queryParams = [
      firstName || current.firstName,
      lastName || current.lastName,
      email || current.email,
      studentEmail !== undefined ? studentEmail : current.studentEmail,
      program || current.program,
      profile_pic !== undefined ? profile_pic : current.profile_pic,
      username || current.username,
      plaintextPassword,
      hashedPassword,
    ];

    // Add status update if provided
    if (status !== undefined) {
      updateQuery += `, status=?`;
      queryParams.push(status);
    }

    // Only update idField if it's actually being changed
    if (idField && idValue !== null && idValue !== undefined) {
      updateQuery += `, ${idField}=?`;
      queryParams.push(idValue);
    }

    updateQuery += ` WHERE userId=?`;
    queryParams.push(id);

    await db.query(updateQuery, queryParams);

    // Determine editorId (who updated) - needed for logging and registry
    // Try to get from JWT token (req.user.userId) if available, otherwise from body or get admin
    let editorId = req.user?.userId || req.body.updatedBy || req.body.editorId;
    if (!editorId) {
      const [admin] = await db.query(`SELECT userId FROM users WHERE role='admin' LIMIT 1`);
      if (admin.length > 0) editorId = admin[0].userId;
    }

    // Ensure editorId exists before proceeding
    if (!editorId) {
      return res.status(400).json({ error: "Unable to determine who is making this update. Please ensure you are authenticated." });
    }

    // If approving a student, add their student ID to student_registry if not already there
    if (status === "approved" && current.role === "student") {
      const studentIdToRegister = studentId || current.studentId;
      const programToRegister = program || current.program;
      
      if (studentIdToRegister && current.status !== "approved") {
        // Check if student ID already exists in registry
        const [existingRegistry] = await db.query(
          "SELECT id FROM student_registry WHERE studentId = ?",
          [studentIdToRegister]
        );

        if (existingRegistry.length === 0 && editorId) {
          try {
            // Add student ID to registry
            await db.query(
              `INSERT INTO student_registry (studentId, program, registered_by) 
               VALUES (?, ?, ?)`,
              [studentIdToRegister, programToRegister || null, editorId]
            );
            console.log(`✅ Student ID ${studentIdToRegister} added to student_registry upon approval by admin ID ${editorId}`);
          } catch (regErr) {
            console.error("Failed to add student ID to registry:", regErr);
            // Don't fail the approval if registry insert fails
          }
        } else if (existingRegistry.length > 0) {
          console.log(`ℹ️ Student ID ${studentIdToRegister} already exists in registry, skipping addition`);
        }

        // Send approval email to student
        const studentEmailAddress = studentEmail || current.studentEmail || current.email;
        if (studentEmailAddress) {
          try {
            await sendStudentApprovalEmail(
              studentEmailAddress,
              firstName || current.firstName,
              lastName || current.lastName,
              studentIdToRegister,
              username || current.username
            );
            console.log(`✅ Approval email sent to student: ${studentEmailAddress}`);
          } catch (emailErr) {
            console.error("❌ Failed to send student approval email (non-blocking):", emailErr);
          }
        }
      }
    }

    // If approving a faculty, send approval email
    if (status === "approved" && current.role === "faculty" && current.status !== "approved") {
      const facultyEmailAddress = email || current.email;
      if (facultyEmailAddress) {
        try {
          await sendFacultyApprovalEmail(
            facultyEmailAddress,
            firstName || current.firstName,
            lastName || current.lastName,
            username || current.username
          );
          console.log(`✅ Approval email sent to faculty: ${facultyEmailAddress}`);
        } catch (emailErr) {
          console.error("❌ Failed to send faculty approval email (non-blocking):", emailErr);
        }
      }
    }

    // If declining a student, send decline email
    if ((status === "rejected" || status === "declined") && current.role === "student" && current.status !== "rejected" && current.status !== "declined") {
      const studentEmailAddress = studentEmail || current.studentEmail || current.email;
      const studentIdToUse = studentId || current.studentId;
      if (studentEmailAddress) {
        try {
          await sendStudentDeclineEmail(
            studentEmailAddress,
            firstName || current.firstName,
            lastName || current.lastName,
            studentIdToUse
          );
          console.log(`✅ Decline email sent to student: ${studentEmailAddress}`);
        } catch (emailErr) {
          console.error("❌ Failed to send student decline email (non-blocking):", emailErr);
        }
      }
    }

    // If declining a faculty, send decline email
    if ((status === "rejected" || status === "declined") && current.role === "faculty" && current.status !== "rejected" && current.status !== "declined") {
      const facultyEmailAddress = email || current.email;
      if (facultyEmailAddress) {
        try {
          await sendFacultyDeclineEmail(
            facultyEmailAddress,
            firstName || current.firstName,
            lastName || current.lastName
          );
          console.log(`✅ Decline email sent to faculty: ${facultyEmailAddress}`);
        } catch (emailErr) {
          console.error("❌ Failed to send faculty decline email (non-blocking):", emailErr);
        }
      }
    }

    // Get editor info for logging
    const [editorInfo] = await db.query(`SELECT firstName, lastName, role FROM users WHERE userId=?`, [editorId]);
    if (!editorInfo || editorInfo.length === 0) {
      return res.status(404).json({ error: "Editor user not found. Cannot proceed with update." });
    }
    const editor = editorInfo[0];
    const editorName = `${editor.firstName} ${editor.lastName}`;

    const targetName = `${firstName || current.firstName} ${lastName || current.lastName}`;
    const isSelfEdit = parseInt(editorId) === parseInt(id);
    const editedTarget = isSelfEdit ? "their" : `${targetName}’s`;

    let actionDetail = "";
    const firstChanged = firstName && firstName !== current.firstName;
    const lastChanged = lastName && lastName !== current.lastName;

    if (firstChanged && !lastChanged) {
      actionDetail = `edited ${editedTarget} first name, changes applied automatically to username and password.`;
    } else if (!firstChanged && lastChanged) {
      actionDetail = `edited ${editedTarget} last name, changes applied automatically to username and password.`;
    } else if (firstChanged && lastChanged) {
      actionDetail = `edited ${editedTarget} first and last name, changes applied automatically to username and password.`;
    } else {
      const changes = [];
      if (studentId && studentId !== current.studentId) changes.push("student ID");
      if (encoderId && encoderId !== current.encoderId) changes.push("encoder ID");
      if (email && email !== current.email) changes.push("email");
      if (program && program !== current.program) changes.push("program");
      if (username && username !== current.username) changes.push("username");
      if (password && password !== current.password) changes.push("password");
      if (profile_pic && profile_pic !== current.profile_pic) changes.push("profile picture");

      actionDetail = changes.length > 0
        ? `edited ${editedTarget} ${changes.join(", ")}.`
        : `edited ${editedTarget} profile.`;
    }

    await db.query(
      `INSERT INTO account_logs (user_id, action, details)
       VALUES (?, ?, ?)`,
      [editorId, "Profile Updated", actionDetail]
    );

    res.json({ message: "Profile updated successfully." });
  } catch (err) {
    console.error("Error updating profile:", err);
    res.status(500).json({ error: err.message });
  }
};




/** ✅ Change user password */
export const changePassword = async (req, res) => {
  const { id } = req.params;
  const { newPassword } = req.body;

  try {
    // Hash the new password before storing
    const hashedPassword = await hashPassword(newPassword);

    // Update both plaintext_password and hash_password
    await db.query(`UPDATE users SET plaintext_password=?, hash_password=? WHERE userId=?`, [newPassword, hashedPassword, id]);

    // Get user info for logging
    const [user] = await db.query(`SELECT firstName, lastName, role FROM users WHERE userId=?`, [id]);
    const userData = user[0];

    // ✅ Log password change
    await db.query(
      `INSERT INTO account_logs (user_id, action, details)
       VALUES (?, ?, ?)`,
      [id, "Password Changed", `${userData.role} (${userData.firstName} ${userData.lastName}) changed their password.`]
    );

    res.json({ message: "Password changed successfully." });
  } catch (err) {
    console.error("Error changing password:", err);
    res.status(500).json({ error: err.message });
  }
};


// Multer config for storing uploaded profile pictures
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = "./uploads/profile-pics";
    // create folder if not exists
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    // unique filename: userId + timestamp + extension
    const ext = path.extname(file.originalname);
    cb(null, `user-${req.params.id}-${Date.now()}${ext}`);
  }
});

export const upload = multer({ storage });

export const deleteUser = async (req, res) => {
  const { id } = req.params;

  try {
    // Fetch user to delete
    const [existing] = await db.query("SELECT * FROM users WHERE userId=?", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }
    const targetUser = existing[0];

    // Delete profile picture if exists
    const profilePic = targetUser.profile_pic;
    if (profilePic) {
      const filePath = path.isAbsolute(profilePic) ? profilePic : path.join("backend", profilePic);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }

    // Save admin info for logging before deletion
    const [adminResult] = await db.query(`SELECT userId, firstName, lastName FROM users WHERE role='admin' LIMIT 1`);
    const admin = adminResult.length > 0 ? adminResult[0] : null;

    // Find all tables with foreign keys referencing users.userId
    try {
      const [fkConstraints] = await db.query(`
        SELECT 
          TABLE_NAME,
          COLUMN_NAME,
          CONSTRAINT_NAME
        FROM information_schema.KEY_COLUMN_USAGE
        WHERE REFERENCED_TABLE_SCHEMA = DATABASE()
          AND REFERENCED_TABLE_NAME = 'users'
          AND REFERENCED_COLUMN_NAME = 'userId'
      `);

      console.log(`Found ${fkConstraints.length} foreign key constraints referencing users.userId`);

      // Handle each foreign key constraint
      for (const fk of fkConstraints) {
        const tableName = fk.TABLE_NAME;
        const columnName = fk.COLUMN_NAME;

        try {
          // For certain tables, set to NULL instead of deleting
          if (tableName === 'projects' && columnName === 'encoder_id') {
            await db.query(`UPDATE ${tableName} SET ${columnName} = NULL WHERE ${columnName} = ?`, [id]);
            console.log(`Set ${columnName} to NULL in ${tableName}`);
          } else {
            // For other tables, delete the records
            await db.query(`DELETE FROM ${tableName} WHERE ${columnName} = ?`, [id]);
            console.log(`Deleted records from ${tableName} where ${columnName} = ${id}`);
          }
        } catch (tableErr) {
          console.warn(`Warning: Could not handle ${tableName}.${columnName}:`, tableErr.message);
        }
      }
    } catch (fkErr) {
      console.warn("Warning: Could not query foreign key constraints, using manual cleanup:", fkErr.message);
      
      // Fallback: Manual cleanup for known tables
      // 1️⃣ Get all notification IDs for this user
      try {
        const [userNotifications] = await db.query(
          "SELECT notification_id FROM notifications WHERE user_id=?",
          [id]
        );
        const notificationIds = userNotifications.map(n => n.notification_id);

        // Delete notification_status rows first
        if (notificationIds.length > 0) {
          await db.query(
            `DELETE FROM notification_status WHERE notification_id IN (${notificationIds.map(() => '?').join(',')})`,
            notificationIds
          );
        }

        // Delete notifications
        await db.query("DELETE FROM notifications WHERE user_id=?", [id]);
      } catch (notifErr) {
        if (notifErr.code !== 'ER_NO_SUCH_TABLE') {
          console.warn("Warning: Could not delete notifications:", notifErr.message);
        }
      }

      // 2️⃣ Handle projects
      try {
        await db.query("UPDATE projects SET encoder_id = NULL WHERE encoder_id = ?", [id]);
      } catch (projectErr) {
        if (projectErr.code !== 'ER_BAD_FIELD_ERROR' && projectErr.code !== 'ER_NO_SUCH_TABLE') {
          console.warn("Warning: Could not update projects:", projectErr.message);
        }
      }

      // 3️⃣ Delete search logs
      try {
        await db.query("DELETE FROM search_logs WHERE user_id = ?", [id]);
      } catch (searchLogErr) {
        if (searchLogErr.code !== 'ER_NO_SUCH_TABLE') {
          console.warn("Warning: Could not delete search logs:", searchLogErr.message);
        }
      }

      // 4️⃣ Delete account logs
      try {
        await db.query("DELETE FROM account_logs WHERE user_id=?", [id]);
      } catch (logErr) {
        if (logErr.code !== 'ER_NO_SUCH_TABLE') {
          console.warn("Warning: Could not delete account logs:", logErr.message);
        }
      }
    }

    // Temporarily disable foreign key checks to ensure user deletion
    await db.query("SET FOREIGN_KEY_CHECKS = 0");

    try {
      // Delete the user
      await db.query("DELETE FROM users WHERE userId=?", [id]);
      console.log(`User ${id} deleted successfully`);
    } finally {
      // Re-enable foreign key checks
      await db.query("SET FOREIGN_KEY_CHECKS = 1");
    }

    // Log the deletion (after user deletion, using admin)
    if (admin) {
      try {
        const adminName = `${admin.firstName} ${admin.lastName}`;
        await db.query(
          "INSERT INTO account_logs (user_id, action, details) VALUES (?, ?, ?)",
          [admin.userId, "Account Deleted", `${adminName} deleted ${targetUser.firstName} ${targetUser.lastName} account.`]
        );
      } catch (logErr) {
        console.warn("Could not log deletion:", logErr.message);
      }
    }

    res.json({ message: "User deleted successfully." });
  } catch (err) {
    console.error("Error deleting user:", err);
    console.error("Error code:", err.code);
    console.error("Error message:", err.message);
    console.error("Error sql:", err.sql);
    
    // Ensure foreign key checks are re-enabled even on error
    try {
      await db.query("SET FOREIGN_KEY_CHECKS = 1");
    } catch (resetErr) {
      console.error("Failed to re-enable foreign key checks:", resetErr);
    }
    
    // Provide more detailed error message
    let errorMessage = err.message || "Failed to delete user";
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      const match = err.message.match(/`(\w+)`/);
      const tableName = match ? match[1] : 'another table';
      errorMessage = `Cannot delete user because they have related records in ${tableName}. Please remove related data first.`;
    } else if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      errorMessage = "Referential integrity error. Please contact administrator.";
    }
    
    res.status(500).json({ error: errorMessage, details: err.message });
  }
};
