import express from "express";
import { getAllPrograms, addProgram, updateProgram, deleteProgram } from "../controllers/programController.js";
import { verifyToken, requireRole } from "../middleware/authMiddleware.js";
import db from "../db.js";

const router = express.Router();

/**
 * GET /api/programs
 * Get all programs
 * Public endpoint (no authentication required) - needed for signup form
 */
router.get("/", async (req, res) => {
  try {
    const programs = await getAllPrograms();
    res.json({ 
      success: true, 
      programs: programs 
    });
  } catch (err) {
    console.error("Error fetching programs:", err);
    res.status(500).json({ 
      success: false, 
      error: "Failed to fetch programs" 
    });
  }
});

/**
 * GET /api/programs/authenticated
 * Get all programs (requires authentication)
 * This endpoint is kept for backward compatibility if needed
 */
router.get("/authenticated", verifyToken, async (req, res) => {
  try {
    const programs = await getAllPrograms();
    res.json({ 
      success: true, 
      programs: programs 
    });
  } catch (err) {
    console.error("Error fetching programs:", err);
    res.status(500).json({ 
      success: false, 
      error: "Failed to fetch programs" 
    });
  }
});

/**
 * POST /api/programs
 * Add a new program
 * Body: { program_name: string, program_description?: string, research_type_ids?: number[] }
 * Requires authentication (encoder or admin)
 */
router.post("/", verifyToken, async (req, res) => {
  try {
    const { program_name, program_description, research_type_ids } = req.body;
    const userId = req.user.userId; // From JWT token

    if (!program_name || typeof program_name !== "string") {
      return res.status(400).json({ 
        success: false, 
        error: "program_name is required and must be a string" 
      });
    }

    // Fetch encoderId from users table
    let encoderId = null;
    try {
      const [userRows] = await db.query(
        `SELECT encoderId FROM users WHERE userId = ?`,
        [userId]
      );
      if (userRows.length > 0 && userRows[0].encoderId) {
        encoderId = userRows[0].encoderId;
      }
    } catch (err) {
      console.error("Error fetching encoderId:", err);
      // Continue without encoderId if fetch fails
    }

    const result = await addProgram(program_name, program_description, encoderId, research_type_ids);
    
    if (result.success) {
      res.json({ 
        success: true, 
        message: "Program added successfully",
        program: {
          id: result.id,
          program_name: result.program_name,
          program_description: result.program_description,
          encoder_id: result.encoder_id,
          research_type_ids: result.research_type_ids || []
        }
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: result.error 
      });
    }
  } catch (err) {
    console.error("Error in add program route:", err);
    res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
});

/**
 * PUT /api/programs/:programName
 * Update a program
 * Body: { program_name: string, program_description?: string, research_type_ids?: number[] }
 * Requires authentication (encoder or admin)
 */
router.put("/:programName", verifyToken, async (req, res) => {
  try {
    const { programName } = req.params;
    const { program_name, program_description, research_type_ids } = req.body;

    if (!programName) {
      return res.status(400).json({ 
        success: false, 
        error: "Program name parameter is required" 
      });
    }

    if (!program_name || typeof program_name !== "string") {
      return res.status(400).json({ 
        success: false, 
        error: "program_name is required and must be a string" 
      });
    }

    const result = await updateProgram(programName, program_name, program_description, research_type_ids);
    
    if (result.success) {
      res.json({ 
        success: true, 
        message: result.message || "Program updated successfully",
        program: {
          program_name: result.program_name,
          program_description: result.program_description,
          research_type_ids: result.research_type_ids || []
        }
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: result.error 
      });
    }
  } catch (err) {
    console.error("Error in update program route:", err);
    res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
});

/**
 * DELETE /api/programs/:programName
 * Delete a program
 * Requires authentication (encoder or admin)
 */
router.delete("/:programName", verifyToken, async (req, res) => {
  try {
    const { programName } = req.params;

    if (!programName) {
      return res.status(400).json({ 
        success: false, 
        error: "Program name is required" 
      });
    }

    const result = await deleteProgram(programName);
    
    if (result.success) {
      res.json({ 
        success: true, 
        message: result.message || "Program deleted successfully"
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: result.error 
      });
    }
  } catch (err) {
    console.error("Error in delete program route:", err);
    res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
});

export default router;
