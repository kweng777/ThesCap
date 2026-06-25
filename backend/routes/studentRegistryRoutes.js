import express from "express";
import { getAllStudentRegistries, addStudentRegistry, updateStudentRegistry, deleteStudentRegistry } from "../controllers/studentRegistryController.js";
import { verifyToken, requireRole } from "../middleware/authMiddleware.js";

const router = express.Router();

/**
 * GET /api/student-registry
 * Get all registered student IDs
 * Requires authentication (admin)
 */
router.get("/", verifyToken, requireRole("admin"), async (req, res) => {
  try {
    const registries = await getAllStudentRegistries();
    res.json({ 
      success: true, 
      registries: registries 
    });
  } catch (err) {
    console.error("Error fetching student registries:", err);
    res.status(500).json({ 
      success: false, 
      error: "Failed to fetch student registries" 
    });
  }
});

/**
 * POST /api/student-registry
 * Register a new student ID
 * Body: { studentId: string (format: 0000-0000), program: string }
 * Requires authentication (admin)
 */
router.post("/", verifyToken, requireRole("admin"), async (req, res) => {
  try {
    const { studentId, program } = req.body;
    const userId = req.user.userId; // From JWT token (admin ID)

    if (!studentId || typeof studentId !== "string") {
      return res.status(400).json({ 
        success: false, 
        error: "studentId is required and must be a string" 
      });
    }

    const result = await addStudentRegistry(studentId, program, userId);
    
    if (result.success) {
      res.json({ 
        success: true, 
        message: "Student ID registered successfully",
        registry: {
          id: result.id,
          studentId: result.studentId,
          program: result.program,
          registered_by: result.registered_by,
          registered_at: result.registered_at
        }
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: result.error 
      });
    }
  } catch (err) {
    console.error("Error in add student registry route:", err);
    res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
});

/**
 * PUT /api/student-registry/:id
 * Update an existing student ID registry
 * Body: { studentId: string (format: 0000-0000), program: string }
 * Requires authentication (admin)
 */
router.put("/:id", verifyToken, requireRole("admin"), async (req, res) => {
  try {
    const { id } = req.params;
    const { studentId, program } = req.body;
    const userId = req.user.userId; // From JWT token (admin ID)

    if (!studentId || typeof studentId !== "string") {
      return res.status(400).json({ 
        success: false, 
        error: "studentId is required and must be a string" 
      });
    }

    const result = await updateStudentRegistry(id, studentId, program, userId);
    
    if (result.success) {
      res.json({ 
        success: true, 
        message: "Student ID updated successfully",
        registry: {
          id: result.id,
          studentId: result.studentId,
          program: result.program,
          registered_by: result.registered_by,
          registered_at: result.registered_at
        }
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: result.error 
      });
    }
  } catch (err) {
    console.error("Error in update student registry route:", err);
    res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
});

/**
 * DELETE /api/student-registry/:id
 * Delete a student ID registry
 * Requires authentication (admin)
 */
router.delete("/:id", verifyToken, requireRole("admin"), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId; // From JWT token (admin ID)

    const result = await deleteStudentRegistry(id, userId);
    
    if (result.success) {
      res.json({ 
        success: true, 
        message: "Student ID deleted successfully"
      });
    } else {
      res.status(400).json({ 
        success: false, 
        error: result.error 
      });
    }
  } catch (err) {
    console.error("Error in delete student registry route:", err);
    res.status(500).json({ 
      success: false, 
      error: "Internal server error" 
    });
  }
});

export default router;

