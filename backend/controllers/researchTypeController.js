import db from "../db.js";

/**
 * Get all research types from the database
 * @returns {Promise<Array>} - Array of { id, type_name, encoder_id }
 */
export async function getAllResearchTypes() {
  try {
    const [rows] = await db.query(
      `SELECT id, type_name, encoder_id 
       FROM research_type 
       ORDER BY type_name ASC`
    );
    return rows || [];
  } catch (err) {
    console.error("Error fetching research types:", err);
    return [];
  }
}

/**
 * Add a new research type to the database
 * @param {string} typeName - The research type name
 * @param {number} encoderId - The encoder ID who created the research type
 * @returns {Promise<Object>} - Result object with success status
 */
export async function addResearchType(typeName, encoderId) {
  try {
    // Validate type name is not empty
    const trimmedName = typeName?.trim();
    if (!trimmedName || trimmedName.length === 0) {
      return { 
        success: false, 
        error: "Research type name cannot be empty" 
      };
    }

    // encoderId is optional - will be fetched from route if not provided

    // Check if research type already exists (case-insensitive)
    const [existing] = await db.query(
      `SELECT id FROM research_type 
       WHERE LOWER(TRIM(type_name)) = LOWER(TRIM(?))`,
      [trimmedName]
    );

    if (existing.length > 0) {
      return { 
        success: false, 
        error: `${trimmedName} has already been added. Please try again.` 
      };
    }

    // Insert new research type with encoder_id
    const [result] = await db.query(
      `INSERT INTO research_type (type_name, encoder_id) 
       VALUES (?, ?)`,
      [trimmedName, encoderId]
    );

    return { 
      success: true, 
      id: result.insertId,
      type_name: trimmedName,
      encoder_id: encoderId
    };
  } catch (err) {
    console.error("Error adding research type:", err);
    return { 
      success: false, 
      error: err.message || "Failed to add research type" 
    };
  }
}

/**
 * Update a research type in the database
 * @param {string} oldTypeName - The current research type name to update
 * @param {string} newTypeName - The new research type name
 * @returns {Promise<Object>} - Result object with success status
 */
export async function updateResearchType(oldTypeName, newTypeName) {
  try {
    const trimmedOldName = oldTypeName?.trim();
    const trimmedNewName = newTypeName?.trim();
    
    if (!trimmedOldName || trimmedOldName.length === 0) {
      return { 
        success: false, 
        error: "Old research type name cannot be empty" 
      };
    }

    if (!trimmedNewName || trimmedNewName.length === 0) {
      return { 
        success: false, 
        error: "New research type name cannot be empty" 
      };
    }

    // Check if old research type exists
    const [existing] = await db.query(
      `SELECT id FROM research_type 
       WHERE LOWER(TRIM(type_name)) = LOWER(TRIM(?))`,
      [trimmedOldName]
    );

    if (existing.length === 0) {
      return { 
        success: false, 
        error: "Research type not found" 
      };
    }

    // If the name is being changed, check if new name already exists
    if (trimmedOldName.toLowerCase() !== trimmedNewName.toLowerCase()) {
      const [nameExists] = await db.query(
        `SELECT id FROM research_type 
         WHERE LOWER(TRIM(type_name)) = LOWER(TRIM(?))`,
        [trimmedNewName]
      );

      if (nameExists.length > 0) {
        return { 
          success: false, 
          error: `${trimmedNewName} has already been added. Please try again.` 
        };
      }
    }

    // Update the research type
    await db.query(
      `UPDATE research_type 
       SET type_name = ?
       WHERE LOWER(TRIM(type_name)) = LOWER(TRIM(?))`,
      [trimmedNewName, trimmedOldName]
    );

    return { 
      success: true, 
      message: "Research type updated successfully",
      type_name: trimmedNewName
    };
  } catch (err) {
    console.error("Error updating research type:", err);
    return { 
      success: false, 
      error: err.message || "Failed to update research type" 
    };
  }
}

/**
 * Delete a research type from the database
 * @param {string} typeName - The research type name to delete
 * @returns {Promise<Object>} - Result object with success status
 */
export async function deleteResearchType(typeName) {
  try {
    const trimmedName = typeName?.trim();
    if (!trimmedName || trimmedName.length === 0) {
      return { 
        success: false, 
        error: "Research type name cannot be empty" 
      };
    }

    // Check if research type exists
    const [existing] = await db.query(
      `SELECT id FROM research_type 
       WHERE LOWER(TRIM(type_name)) = LOWER(TRIM(?))`,
      [trimmedName]
    );

    if (existing.length === 0) {
      return { 
        success: false, 
        error: "Research type not found" 
      };
    }

    // Delete the research type
    await db.query(
      `DELETE FROM research_type 
       WHERE LOWER(TRIM(type_name)) = LOWER(TRIM(?))`,
      [trimmedName]
    );

    return { 
      success: true, 
      message: "Research type deleted successfully" 
    };
  } catch (err) {
    console.error("Error deleting research type:", err);
    return { 
      success: false, 
      error: err.message || "Failed to delete research type" 
    };
  }
}

