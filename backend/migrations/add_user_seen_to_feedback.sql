-- Migration: Add user_seen column to feedback table
-- This column tracks when a user has viewed their feedback reply
-- Run this migration to enable the feedback badge count feature

ALTER TABLE feedback 
ADD COLUMN user_seen DATETIME NULL DEFAULT NULL 
AFTER updated_at;

-- Add index for better query performance
CREATE INDEX idx_feedback_user_seen ON feedback(userId, user_seen);


