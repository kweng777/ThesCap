import express from "express";
import { getAllResearchTypes, addResearchType, updateResearchType, deleteResearchType } from "../controllers/researchTypeController.js";
import { verifyToken } from "../middleware/authMiddleware.js";
import db from "../db.js";

const router = express.Router();

/**
 * GET /api/research-types
 * Get all research types
 * Requires authentication
 */
router.get("/", verifyToken, async (req, res) => {
  try {
    const researchTypes = await getAllResearchTypes();
    res.json({ 
      success: true, 
      researchTypes: researchTypes 
    });
  } catch (err) {
    console.error("Error fetching research types:", err);
    res.status(500).json({ 
      success: false, 
      error: "Failed to fetch research types" 
    });
  }
});

/**
 * POST /api/research-types
 * Add a new research type
 * Body: { type_name: string, encoder_id: number }
 * Requires authentication (encoder or admin)
 */
router.post("/", verifyToken, async (req, res) => {
  try {
    const { type_name, encoder_id } = req.body;
    const userId = req.user.userId; // From JWT token

    if (!type_name || typeof type_name !== "string") {
      return res.status(400).json({ 
        success: false, 
        error: "type_name is required and must be a string" 
      });
    }

    // Use encoder_id from body or fetch from users table
    let encoderId = encoder_id;
    if (!encoderId) {
      try {
        const [userRows] = await db.query(
          `SELECT encoderId FROM users WHERE userId = ?`,
          [userId]
        );
        if (userRows.length > 0 && userRows[0].encoderId) {
          encoderId = userRows[0].encoderId;
        } else {
          // If no encoderId found, use userId as fallback (convert to int)
          encoderId = parseInt(userId);
        }
      } catch (err) {
        console.error("Error fetching encoderId:", err);
        encoderId = parseInt(userId); // Fallback to userId (convert to int)
      }
    } else {
      // Ensure encoderId is an integer
      encoderId = parseInt(encoderId);
    }
    
    // If still no encoderId, use userId as final fallback
    if (!encoderId || isNaN(encoderId)) {
      encoderId = parseInt(userId);
    }

    const result = await addResearchType(type_name, encoderId);
    
    if (result.success) {
      res.json({ 
        success: true, 
        message: "Research type added successfully",
        researchType: {
          id: result.id,
          type_name: result.type_name,
          encoder_id: result.encoder_id
        }
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: result.error 
      });
    }
  } catch (err) {
    console.error("Error in add research type route:", err);
    res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
});

/**
 * PUT /api/research-types/:typeName
 * Update a research type
 * Body: { type_name: string }
 * Requires authentication (encoder or admin)
 */
router.put("/:typeName", verifyToken, async (req, res) => {
  try {
    const { typeName } = req.params;
    const { type_name } = req.body;

    if (!typeName) {
      return res.status(400).json({ 
        success: false, 
        error: "Research type name parameter is required" 
      });
    }

    if (!type_name || typeof type_name !== "string") {
      return res.status(400).json({ 
        success: false, 
        error: "type_name is required and must be a string" 
      });
    }

    const result = await updateResearchType(typeName, type_name);
    
    if (result.success) {
      res.json({ 
        success: true, 
        message: result.message || "Research type updated successfully",
        researchType: {
          type_name: result.type_name
        }
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: result.error 
      });
    }
  } catch (err) {
    console.error("Error in update research type route:", err);
    res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
});

/**
 * DELETE /api/research-types/:typeName
 * Delete a research type
 * Requires authentication (encoder or admin)
 */
router.delete("/:typeName", verifyToken, async (req, res) => {
  try {
    const { typeName } = req.params;

    if (!typeName) {
      return res.status(400).json({ 
        success: false, 
        error: "Research type name is required" 
      });
    }

    const result = await deleteResearchType(typeName);
    
    if (result.success) {
      res.json({ 
        success: true, 
        message: result.message || "Research type deleted successfully"
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: result.error 
      });
    }
  } catch (err) {
    console.error("Error in delete research type route:", err);
    res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
});

export default router;

