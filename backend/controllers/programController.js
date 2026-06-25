import db from "../db.js";

const normalizeResearchTypeIds = (researchTypeIds = []) => {
  if (!Array.isArray(researchTypeIds)) return [];
  return [...new Set(
    researchTypeIds
      .map((id) => Number(id))
      .filter((id) => Number.isInteger(id) && id > 0)
  )];
};

const formatProgramRows = (rows = []) => {
  return rows.map((row) => {
    const ids = row.research_type_ids
      ? String(row.research_type_ids).split(",").map((id) => Number(id)).filter(Boolean)
      : [];
    const names = row.research_type_names
      ? String(row.research_type_names).split("||").filter(Boolean)
      : [];

    return {
      id: row.id,
      program_name: row.program_name,
      program_description: row.program_description,
      encoder_id: row.encoder_id,
      research_type_ids: ids,
      research_types: names.map((name, index) => ({
        id: ids[index],
        type_name: name
      }))
    };
  });
};

/**
 * Get all programs from the database
 * @returns {Promise<Array>} - Array of { id, program_name, program_description, encoder_id }
 */
export async function getAllPrograms() {
  try {
    const [rows] = await db.query(
      `SELECT 
         p.id, 
         p.program_name, 
         p.program_description, 
         p.encoder_id,
         GROUP_CONCAT(rt.id ORDER BY rt.type_name SEPARATOR ',') AS research_type_ids,
         GROUP_CONCAT(rt.type_name ORDER BY rt.type_name SEPARATOR '||') AS research_type_names
       FROM programs p
       LEFT JOIN program_research_types prt ON prt.program_id = p.id
       LEFT JOIN research_type rt ON rt.id = prt.research_type_id
       GROUP BY p.id, p.program_name, p.program_description, p.encoder_id
       ORDER BY program_name ASC`
    );
    return formatProgramRows(rows || []);
  } catch (err) {
    console.error("Error fetching programs:", err);
    return [];
  }
}

/**
 * Add a new program to the database
 * @param {string} programName - The program name
 * @param {string} programDescription - The program description
 * @param {string} encoderId - The encoder ID who created the program
 * @returns {Promise<Object>} - Result object with success status
 */
export async function addProgram(programName, programDescription, encoderId = null, researchTypeIds = []) {
  const connection = await db.getConnection();
  try {
    // Validate program name is not empty
    const trimmedName = programName?.trim();
    if (!trimmedName || trimmedName.length === 0) {
      return { 
        success: false, 
        error: "Program name cannot be empty" 
      };
    }

    // Check if program already exists (case-insensitive)
    const [existing] = await connection.query(
      `SELECT id FROM programs 
       WHERE LOWER(TRIM(program_name)) = LOWER(TRIM(?))`,
      [trimmedName]
    );

    if (existing.length > 0) {
      return { 
        success: false, 
        error: "Program name already exists" 
      };
    }

    // Insert new program with encoder_id
    await connection.beginTransaction();

    const [result] = await connection.query(
      `INSERT INTO programs (program_name, program_description, encoder_id) 
       VALUES (?, ?, ?)`,
      [trimmedName, programDescription?.trim() || trimmedName, encoderId]
    );

    const cleanResearchTypeIds = normalizeResearchTypeIds(researchTypeIds);
    if (cleanResearchTypeIds.length > 0) {
      await connection.query(
        `INSERT IGNORE INTO program_research_types (program_id, research_type_id) VALUES ?`,
        [cleanResearchTypeIds.map((researchTypeId) => [result.insertId, researchTypeId])]
      );
    }

    await connection.commit();

    return { 
      success: true, 
      id: result.insertId,
      program_name: trimmedName,
      program_description: programDescription?.trim() || trimmedName,
      encoder_id: encoderId,
      research_type_ids: cleanResearchTypeIds
    };
  } catch (err) {
    await connection.rollback();
    console.error("Error adding program:", err);
    return { 
      success: false, 
      error: err.message || "Failed to add program" 
    };
  } finally {
    connection.release();
  }
}

/**
 * Update a program in the database
 * @param {string} oldProgramName - The current program name to update
 * @param {string} newProgramName - The new program name
 * @param {string} programDescription - The new program description
 * @returns {Promise<Object>} - Result object with success status
 */
export async function updateProgram(oldProgramName, newProgramName, programDescription, researchTypeIds = null) {
  const connection = await db.getConnection();
  try {
    const trimmedOldName = oldProgramName?.trim();
    const trimmedNewName = newProgramName?.trim();
    
    if (!trimmedOldName || trimmedOldName.length === 0) {
      return { 
        success: false, 
        error: "Old program name cannot be empty" 
      };
    }

    if (!trimmedNewName || trimmedNewName.length === 0) {
      return { 
        success: false, 
        error: "New program name cannot be empty" 
      };
    }

    // Check if old program exists
    const [existing] = await connection.query(
      `SELECT id FROM programs 
       WHERE LOWER(TRIM(program_name)) = LOWER(TRIM(?))`,
      [trimmedOldName]
    );

    if (existing.length === 0) {
      return { 
        success: false, 
        error: "Program not found" 
      };
    }

    // If the name is being changed, check if new name already exists
    if (trimmedOldName.toLowerCase() !== trimmedNewName.toLowerCase()) {
      const [nameExists] = await connection.query(
        `SELECT id FROM programs 
         WHERE LOWER(TRIM(program_name)) = LOWER(TRIM(?))`,
        [trimmedNewName]
      );

      if (nameExists.length > 0) {
        return { 
          success: false, 
          error: "Program name already exists" 
        };
      }
    }

    await connection.beginTransaction();

    // Update the program
    await connection.query(
      `UPDATE programs 
       SET program_name = ?, program_description = ?
       WHERE LOWER(TRIM(program_name)) = LOWER(TRIM(?))`,
      [trimmedNewName, programDescription?.trim() || trimmedNewName, trimmedOldName]
    );

    const cleanResearchTypeIds = normalizeResearchTypeIds(researchTypeIds);
    if (Array.isArray(researchTypeIds)) {
      const programId = existing[0].id;
      await connection.query(
        `DELETE FROM program_research_types WHERE program_id = ?`,
        [programId]
      );

      if (cleanResearchTypeIds.length > 0) {
        await connection.query(
          `INSERT IGNORE INTO program_research_types (program_id, research_type_id) VALUES ?`,
          [cleanResearchTypeIds.map((researchTypeId) => [programId, researchTypeId])]
        );
      }
    }

    await connection.commit();

    return { 
      success: true, 
      message: "Program updated successfully",
      program_name: trimmedNewName,
      program_description: programDescription?.trim() || trimmedNewName,
      research_type_ids: cleanResearchTypeIds
    };
  } catch (err) {
    await connection.rollback();
    console.error("Error updating program:", err);
    return { 
      success: false, 
      error: err.message || "Failed to update program" 
    };
  } finally {
    connection.release();
  }
}

/**
 * Delete a program from the database
 * @param {string} programName - The program name to delete
 * @returns {Promise<Object>} - Result object with success status
 */
export async function deleteProgram(programName) {
  try {
    const trimmedName = programName?.trim();
    if (!trimmedName || trimmedName.length === 0) {
      return { 
        success: false, 
        error: "Program name cannot be empty" 
      };
    }

    // Check if program exists
    const [existing] = await db.query(
      `SELECT id FROM programs 
       WHERE LOWER(TRIM(program_name)) = LOWER(TRIM(?))`,
      [trimmedName]
    );

    if (existing.length === 0) {
      return { 
        success: false, 
        error: "Program not found" 
      };
    }

    // Delete the program
    await db.query(
      `DELETE FROM programs 
       WHERE LOWER(TRIM(program_name)) = LOWER(TRIM(?))`,
      [trimmedName]
    );

    return { 
      success: true, 
      message: "Program deleted successfully" 
    };
  } catch (err) {
    console.error("Error deleting program:", err);
    return { 
      success: false, 
      error: err.message || "Failed to delete program" 
    };
  }
}

