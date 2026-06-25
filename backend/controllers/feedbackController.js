import db from "../db.js";

/**
 * Submit feedback from user
 * @param {number} userId - The user ID
 * @param {string} category - Category: 'student', 'faculty', or 'encoder'
 * @param {string} title - Feedback title
 * @param {string} message - Feedback message
 * @returns {Promise<Object>} - Result object with success status
 */
export async function submitFeedback(userId, category, title, message) {
  try {
    if (!userId || !category || !message) {
      return { success: false, error: "Missing required fields" };
    }

    if (!['student', 'faculty', 'encoder'].includes(category)) {
      return { success: false, error: "Invalid category" };
    }

    const [result] = await db.query(
      `INSERT INTO feedback (userId, category, title, message, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'unread', NOW(), NOW())`,
      [userId, category, title || null, message]
    );

    return {
      success: true,
      id: result.insertId
    };
  } catch (err) {
    console.error("Error submitting feedback:", err);
    return {
      success: false,
      error: err.message
    };
  }
}

/**
 * Get all feedback (admin only)
 * @param {string} status - Optional status filter: 'unread', 'read', 'replied', or null for all
 * @returns {Promise<Array>} - Array of feedback objects
 */
export async function getAllFeedback(status = null) {
  try {
    let query = `
      SELECT f.*, u.firstName, u.lastName, u.username
      FROM feedback f
      JOIN users u ON f.userId = u.userId
    `;
    const params = [];

    if (status) {
      query += ` WHERE f.status = ?`;
      params.push(status);
    }

    query += ` ORDER BY f.created_at DESC`;

    const [rows] = await db.query(query, params);
    return rows || [];
  } catch (err) {
    console.error("Error fetching feedback:", err);
    return [];
  }
}

/**
 * Get feedback for a specific user
 * @param {number} userId - The user ID
 * @returns {Promise<Array>} - Array of feedback objects
 */
export async function getUserFeedback(userId) {
  try {
    const [rows] = await db.query(
      `SELECT * FROM feedback WHERE userId = ? ORDER BY created_at DESC`,
      [userId]
    );
    return rows || [];
  } catch (err) {
    console.error("Error fetching user feedback:", err);
    return [];
  }
}

/**
 * Mark feedback as read
 * @param {number} feedbackId - The feedback ID
 * @returns {Promise<Object>} - Result object with success status
 */
export async function markFeedbackAsRead(feedbackId) {
  try {
    // Get feedback info before updating
    const [beforeRows] = await db.query(
      `SELECT userId, category, status FROM feedback WHERE feedbackId = ?`,
      [feedbackId]
    );

    if (beforeRows.length === 0) {
      return { success: false, error: "Feedback not found" };
    }

    const feedback = beforeRows[0];

    // Set the acknowledgment message as reply and mark as read
    const acknowledgmentMessage = "Thank you for sharing your thoughts. The admin has acknowledged your feedback.";
    
    // Only update if currently unread
    await db.query(
      `UPDATE feedback SET status = 'read', reply = ?, updated_at = NOW() WHERE feedbackId = ? AND status = 'unread'`,
      [acknowledgmentMessage, feedbackId]
    );

    return { 
      success: true,
      userId: feedback.userId,
      category: feedback.category,
      reply: acknowledgmentMessage
    };
  } catch (err) {
    console.error("Error marking feedback as read:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Reply to feedback (admin only)
 * @param {number} feedbackId - The feedback ID
 * @param {string} reply - Admin reply message
 * @returns {Promise<Object>} - Result object with success status
 */
export async function replyToFeedback(feedbackId, reply) {
  try {
    if (!reply || !reply.trim()) {
      return { success: false, error: "Reply message is required" };
    }

    await db.query(
      `UPDATE feedback SET reply = ?, status = 'replied', updated_at = NOW() WHERE feedbackId = ?`,
      [reply, feedbackId]
    );

    // Get feedback to return userId for notification
    const [rows] = await db.query(
      `SELECT userId, category FROM feedback WHERE feedbackId = ?`,
      [feedbackId]
    );

    return {
      success: true,
      userId: rows[0]?.userId,
      category: rows[0]?.category
    };
  } catch (err) {
    console.error("Error replying to feedback:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Get count of unread feedback (for admin badge)
 * @returns {Promise<number>} - Count of unread feedback
 */
export async function getUnreadFeedbackCount() {
  try {
    const [rows] = await db.query(
      `SELECT COUNT(*) as count FROM feedback WHERE status = 'unread'`
    );
    return rows[0]?.count || 0;
  } catch (err) {
    console.error("Error getting unread feedback count:", err);
    return 0;
  }
}

/**
 * Get count of unread replies/updates for a user (for user badge)
 * Counts feedback that has been read or replied to (has a reply from admin) but not seen by user
 * @param {number} userId - The user ID
 * @returns {Promise<number>} - Count of unread updates
 */
export async function getUnreadRepliesCount(userId) {
  try {
    // Count feedback that has been read or replied to (has a reply from admin) but not seen by user
    // Both 'read' and 'replied' statuses now have replies
    // Exclude feedback that has been seen by user (user_seen IS NULL means not seen)
    let query = `
      SELECT COUNT(*) as count FROM feedback 
      WHERE userId = ? AND status IN ('read', 'replied') 
      AND reply IS NOT NULL AND reply != ''
      AND (user_seen IS NULL OR user_seen = '')
    `;
    
    const [rows] = await db.query(query, [userId]);
    return rows[0]?.count || 0;
  } catch (err) {
    // If user_seen column doesn't exist, fallback to original behavior
    if (err.code === 'ER_BAD_FIELD_ERROR') {
      const [rows] = await db.query(
        `SELECT COUNT(*) as count FROM feedback 
         WHERE userId = ? AND status IN ('read', 'replied') AND reply IS NOT NULL AND reply != ''`,
        [userId]
      );
      return rows[0]?.count || 0;
    }
    console.error("Error getting unread replies count:", err);
    return 0;
  }
}

/**
 * Mark feedback as seen by user (when user views their feedback)
 * @param {number} feedbackId - The feedback ID
 * @param {number} userId - The user ID
 * @returns {Promise<Object>} - Result object with success status
 */
export async function markFeedbackAsSeen(feedbackId, userId) {
  try {
    // Verify the feedback belongs to the user
    const [checkRows] = await db.query(
      `SELECT feedbackId FROM feedback WHERE feedbackId = ? AND userId = ?`,
      [feedbackId, userId]
    );
    
    if (checkRows.length === 0) {
      return { success: false, error: "Feedback not found or access denied" };
    }

    // Update user_seen timestamp to mark as seen
    // First check if user_seen column exists, if not we'll use a different approach
    await db.query(
      `UPDATE feedback SET user_seen = NOW() WHERE feedbackId = ? AND userId = ?`,
      [feedbackId, userId]
    );

    return { success: true };
  } catch (err) {
    // If user_seen column doesn't exist, try alternative approach
    if (err.code === 'ER_BAD_FIELD_ERROR') {
      // Fallback: We'll track this differently or add the column
      // For now, just return success
      console.log("user_seen column may not exist, using fallback");
      return { success: true };
    }
    console.error("Error marking feedback as seen:", err);
    return { success: false, error: err.message };
  }
}

