import express from "express";
import { logSearch, getPopularKeywords, getPopularResearchTopics, getCommonTopicsByProgram } from "../controllers/searchLogController.js";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

console.log("✅ Search log routes module loaded");

router.post("/", verifyToken, async (req, res) => {
  try {
    const { search_term } = req.body;
    const userId = req.user.userId; // From JWT token

    if (!search_term || typeof search_term !== "string") {
      return res.status(400).json({ 
        success: false, 
        error: "search_term is required and must be a string" 
      });
    }

    const result = await logSearch(userId, search_term);
    
    if (result.success) {
      res.json({ success: true, message: "Search logged successfully" });
    } else {
      res.status(400).json({ success: false, error: result.error });
    }
  } catch (err) {
    console.error("Error in search log route:", err);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});


router.get("/keywords", verifyToken, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const keywords = await getPopularKeywords(limit);
    
    res.json({ 
      success: true, 
      keywords: keywords 
    });
  } catch (err) {
    console.error("❌ Error fetching popular keywords:", err);
    res.status(500).json({ 
      success: false, 
      error: "Failed to fetch popular keywords",
      details: err.message 
    });
  }
});


router.get("/topics", verifyToken, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const topics = await getPopularResearchTopics(limit);
    
    res.json({ 
      success: true, 
      topics: topics 
    });
  } catch (err) {
    console.error("❌ Error fetching popular research topics:", err);
    res.status(500).json({ 
      success: false, 
      error: "Failed to fetch popular research topics",
      details: err.message 
    });
  }
});

router.get("/common-topics", verifyToken, async (req, res) => {
  try {
    const program = req.query.program || '';
    const year = req.query.year || '';
    const limit = parseInt(req.query.limit) || 10;
    
    const result = await getCommonTopicsByProgram(program, year, limit);
    
    res.json({ 
      success: true, 
      topics: result.topics,
      counts: result.counts,
      programs: result.programs
    });
  } catch (err) {
    console.error("❌ Error fetching common topics by program:", err);
    res.status(500).json({ 
      success: false, 
      error: "Failed to fetch common topics by program",
      details: err.message 
    });
  }
});

export default router;
