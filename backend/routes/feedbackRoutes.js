import express from "express";
import {
  submitFeedback,
  getAllFeedback,
  getUserFeedback,
  markFeedbackAsRead,
  replyToFeedback,
  getUnreadFeedbackCount,
  getUnreadRepliesCount,
  markFeedbackAsSeen
} from "../controllers/feedbackController.js";
import { verifyToken, requireRole } from "../middleware/authMiddleware.js";

const router = express.Router();

console.log("✅ Feedback routes module loaded");

// Submit feedback (student, faculty, encoder)
router.post("/", verifyToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { category, title, message } = req.body;

    if (!category || !message) {
      return res.status(400).json({
        success: false,
        error: "Category and message are required"
      });
    }

    const result = await submitFeedback(userId, category, title, message);

    if (result.success) {
      // Emit socket event to notify admin
      const io = req.app.get("io");
      if (io) {
        io.to("system_broadcast").emit("newFeedback", {
          feedbackId: result.id,
          userId,
          category
        });
      }

      res.json({ success: true, message: "Feedback submitted successfully" });
    } else {
      res.status(400).json({ success: false, error: result.error });
    }
  } catch (err) {
    console.error("Error in feedback route:", err);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

// Get all feedback (admin only)
router.get("/", verifyToken, requireRole("admin"), async (req, res) => {
  try {
    const status = req.query.status || null;
    const feedback = await getAllFeedback(status);

    res.json({
      success: true,
      feedback
    });
  } catch (err) {
    console.error("Error fetching feedback:", err);
    res.status(500).json({
      success: false,
      error: "Failed to fetch feedback"
    });
  }
});

// Get user's own feedback
router.get("/my-feedback", verifyToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const feedback = await getUserFeedback(userId);

    res.json({
      success: true,
      feedback
    });
  } catch (err) {
    console.error("Error fetching user feedback:", err);
    res.status(500).json({
      success: false,
      error: "Failed to fetch feedback"
    });
  }
});

// Mark feedback as read
router.put("/:feedbackId/read", verifyToken, requireRole("admin"), async (req, res) => {
  try {
    const feedbackId = parseInt(req.params.feedbackId);
    const result = await markFeedbackAsRead(feedbackId);

    if (result.success) {
      // Emit socket event to notify user with acknowledgment message
      const io = req.app.get("io");
      if (io && result.userId && result.category) {
        const room = `${result.category}_${result.userId}`;
        const acknowledgmentMessage = "Thank you for sharing your thoughts. The admin has acknowledged your feedback.";
        
        // Emit feedbackRead event for notification
        io.to(room).emit("feedbackRead", {
          feedbackId,
          status: "read",
          message: acknowledgmentMessage
        });
        
        // Also emit feedbackReply event so the reply appears in the UI
        io.to(room).emit("feedbackReply", {
          feedbackId,
          reply: acknowledgmentMessage,
          status: "read"
        });
      }

      res.json({ success: true, message: "Feedback marked as read" });
    } else {
      res.status(400).json({ success: false, error: result.error });
    }
  } catch (err) {
    console.error("Error marking feedback as read:", err);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

// Reply to feedback (admin only)
router.put("/:feedbackId/reply", verifyToken, requireRole("admin"), async (req, res) => {
  try {
    const feedbackId = parseInt(req.params.feedbackId);
    const { reply } = req.body;

    if (!reply) {
      return res.status(400).json({
        success: false,
        error: "Reply message is required"
      });
    }

    const result = await replyToFeedback(feedbackId, reply);

    if (result.success) {
      // Emit socket event to notify user
      const io = req.app.get("io");
      if (io && result.userId && result.category) {
        const room = `${result.category}_${result.userId}`;
        io.to(room).emit("feedbackReply", {
          feedbackId,
          reply
        });
      }

      res.json({ success: true, message: "Reply sent successfully" });
    } else {
      res.status(400).json({ success: false, error: result.error });
    }
  } catch (err) {
    console.error("Error replying to feedback:", err);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

// Get unread feedback count (admin)
router.get("/count/unread", verifyToken, requireRole("admin"), async (req, res) => {
  try {
    const count = await getUnreadFeedbackCount();
    res.json({ success: true, count });
  } catch (err) {
    console.error("Error getting unread feedback count:", err);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

// Get unread replies count (user)
router.get("/count/replies", verifyToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const count = await getUnreadRepliesCount(userId);
    res.json({ success: true, count });
  } catch (err) {
    console.error("Error getting unread replies count:", err);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

// Mark feedback reply as seen by user
router.put("/:feedbackId/seen", verifyToken, async (req, res) => {
  try {
    const feedbackId = parseInt(req.params.feedbackId);
    const userId = req.user.userId;
    const result = await markFeedbackAsSeen(feedbackId, userId);

    if (result.success) {
      res.json({ success: true, message: "Feedback marked as seen" });
    } else {
      res.status(400).json({ success: false, error: result.error });
    }
  } catch (err) {
    console.error("Error marking feedback as seen:", err);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});

export default router;

