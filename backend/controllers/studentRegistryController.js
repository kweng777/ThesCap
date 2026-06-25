import db from "../db.js";

/**
 * Get all registered student IDs from the database
 * @returns {Promise<Array>} - Array of { id, studentId, program, registered_by, registered_at }
 */
export async function getAllStudentRegistries() {
  try {
    const [rows] = await db.query(
      `SELECT id, studentId, program, registered_by, registered_at 
       FROM student_registry 
       ORDER BY registered_at DESC`
    );
    return rows || [];
  } catch (err) {
    console.error("Error fetching student registries:", err);
    return [];
  }
}

/**
 * Add a new student ID to the registry
 * @param {string} studentId - The student ID (format: 0000-0000)
 * @param {string} program - The program name
 * @param {number} registeredBy - The admin ID who registered this
 * @returns {Promise<Object>} - Result object with success status
 */
export async function addStudentRegistry(studentId, program, registeredBy) {
  try {
    // Validate student ID format (0000-0000)
    const trimmedStudentId = studentId?.trim();
    if (!trimmedStudentId || trimmedStudentId.length === 0) {
      return { 
        success: false, 
        error: "Student ID cannot be empty" 
      };
    }

    // Validate format: 0000-0000 (4 digits, hyphen, 4 digits)
    const studentIdPattern = /^\d{4}-\d{4}$/;
    if (!studentIdPattern.test(trimmedStudentId)) {
      return { 
        success: false, 
        error: "Student ID must be in format 0000-0000 (e.g., 2022-2020)" 
      };
    }

    // Check if student ID already exists
    const [existing] = await db.query(
      `SELECT id FROM student_registry 
       WHERE studentId = ?`,
      [trimmedStudentId]
    );

    if (existing.length > 0) {
      return { 
        success: false, 
        error: "This ID number already exists. Please try again." 
      };
    }

    // Validate program
    const trimmedProgram = program?.trim() || null;

    // Validate registeredBy
    if (!registeredBy || isNaN(registeredBy)) {
      return { 
        success: false, 
        error: "Registered by user ID is required" 
      };
    }

    // Insert new student registry
    const [result] = await db.query(
      `INSERT INTO student_registry (studentId, program, registered_by) 
       VALUES (?, ?, ?)`,
      [trimmedStudentId, trimmedProgram, registeredBy]
    );

    // Fetch the newly created record
    const [newRecord] = await db.query(
      `SELECT id, studentId, program, registered_by, registered_at 
       FROM student_registry 
       WHERE id = ?`,
      [result.insertId]
    );

    // Log the action in account_logs
    try {
      await db.query(
        `INSERT INTO account_logs (user_id, action, details) 
         VALUES (?, ?, ?)`,
        [registeredBy, "Student ID Added", `Admin added student ID number ${trimmedStudentId}`]
      );
    } catch (logErr) {
      console.warn("Failed to log student ID registration:", logErr);
      // Don't fail the operation if logging fails
    }

    return { 
      success: true, 
      id: result.insertId,
      studentId: trimmedStudentId,
      program: trimmedProgram,
      registered_by: registeredBy,
      registered_at: newRecord[0]?.registered_at || new Date()
    };
  } catch (err) {
    console.error("Error adding student registry:", err);
    
    // Handle unique constraint violation (database-level check as backup)
    if (err.code === 'ER_DUP_ENTRY' || err.errno === 1062) {
      return { 
        success: false, 
        error: "This ID number already exists. Please try again." 
      };
    }
    
    return { 
      success: false, 
      error: err.message || "Failed to add student registry" 
    };
  }
}

/**
 * Update an existing student registry entry
 * @param {number} id - The registry ID
 * @param {string} studentId - The student ID (format: 0000-0000)
 * @param {string} program - The program name
 * @param {number} updatedBy - The admin ID who is updating this
 * @returns {Promise<Object>} - Result object with success status
 */
export async function updateStudentRegistry(id, studentId, program, updatedBy) {
  try {
    // Validate ID
    if (!id || isNaN(id)) {
      return { 
        success: false, 
        error: "Invalid registry ID" 
      };
    }

    // Validate student ID format (0000-0000)
    const trimmedStudentId = studentId?.trim();
    if (!trimmedStudentId || trimmedStudentId.length === 0) {
      return { 
        success: false, 
        error: "Student ID cannot be empty" 
      };
    }

    // Validate format: 0000-0000 (4 digits, hyphen, 4 digits)
    const studentIdPattern = /^\d{4}-\d{4}$/;
    if (!studentIdPattern.test(trimmedStudentId)) {
      return { 
        success: false, 
        error: "Student ID must be in format 0000-0000 (e.g., 2022-2020)" 
      };
    }

    // Check if student ID already exists in another record
    const [existing] = await db.query(
      `SELECT id FROM student_registry 
       WHERE studentId = ? AND id != ?`,
      [trimmedStudentId, id]
    );

    if (existing.length > 0) {
      return { 
        success: false, 
        error: "This ID number already exists. Please try again." 
      };
    }

    // Validate program
    const trimmedProgram = program?.trim() || null;

    // Get the old record before updating for logging
    const [oldRecord] = await db.query(
      `SELECT studentId, program FROM student_registry WHERE id = ?`,
      [id]
    );

    if (oldRecord.length === 0) {
      return { 
        success: false, 
        error: "Registry not found" 
      };
    }

    const oldStudentId = oldRecord[0].studentId;
    const oldProgram = oldRecord[0].program;

    // Update the student registry
    await db.query(
      `UPDATE student_registry 
       SET studentId = ?, program = ? 
       WHERE id = ?`,
      [trimmedStudentId, trimmedProgram, id]
    );

    // Fetch the updated record
    const [updatedRecord] = await db.query(
      `SELECT id, studentId, program, registered_by, registered_at 
       FROM student_registry 
       WHERE id = ?`,
      [id]
    );

    // Log the action in account_logs
    try {
      const changes = [];
      if (oldStudentId !== trimmedStudentId) {
        changes.push(`student ID from ${oldStudentId} to ${trimmedStudentId}`);
      }
      if (oldProgram !== trimmedProgram) {
        changes.push(`program from ${oldProgram || 'none'} to ${trimmedProgram || 'none'}`);
      }
      const detailsText = changes.length > 0
        ? `Admin edited student ID number: ${changes.join(', ')}`
        : `Admin edited student ID number ${trimmedStudentId}`;
      
      await db.query(
        `INSERT INTO account_logs (user_id, action, details) 
         VALUES (?, ?, ?)`,
        [updatedBy, "Student ID Edited", detailsText]
      );
    } catch (logErr) {
      console.warn("Failed to log student ID update:", logErr);
      // Don't fail the operation if logging fails
    }

    return { 
      success: true, 
      id: updatedRecord[0].id,
      studentId: updatedRecord[0].studentId,
      program: updatedRecord[0].program,
      registered_by: updatedRecord[0].registered_by,
      registered_at: updatedRecord[0].registered_at
    };
  } catch (err) {
    console.error("Error updating student registry:", err);
    
    // Handle unique constraint violation
    if (err.code === 'ER_DUP_ENTRY' || err.errno === 1062) {
      return { 
        success: false, 
        error: "This ID number already exists. Please try again." 
      };
    }
    
    return { 
      success: false, 
      error: err.message || "Failed to update student registry" 
    };
  }
}

/**
 * Delete a student registry entry
 * @param {number} id - The registry ID
 * @param {number} deletedBy - The admin ID who is deleting this
 * @returns {Promise<Object>} - Result object with success status
 */
export async function deleteStudentRegistry(id, deletedBy) {
  try {
    // Validate ID
    if (!id || isNaN(id)) {
      return { 
        success: false, 
        error: "Invalid registry ID" 
      };
    }

    // Check if registry exists and get student ID for logging
    const [existing] = await db.query(
      `SELECT id, studentId FROM student_registry WHERE id = ?`,
      [id]
    );

    if (existing.length === 0) {
      return { 
        success: false, 
        error: "Registry not found" 
      };
    }

    const studentIdToDelete = existing[0].studentId;

    // Delete the registry
    await db.query(
      `DELETE FROM student_registry WHERE id = ?`,
      [id]
    );

    // Log the action in account_logs
    try {
      await db.query(
        `INSERT INTO account_logs (user_id, action, details) 
         VALUES (?, ?, ?)`,
        [deletedBy, "Student ID Deleted", `Admin deleted student ID number ${studentIdToDelete}`]
      );
    } catch (logErr) {
      console.warn("Failed to log student ID deletion:", logErr);
      // Don't fail the operation if logging fails
    }

    return { 
      success: true 
    };
  } catch (err) {
    console.error("Error deleting student registry:", err);
    
    return { 
      success: false, 
      error: err.message || "Failed to delete student registry" 
    };
  }
}

