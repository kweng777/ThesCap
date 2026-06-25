-- Migration: Add resetToken and resetTokenExpiry columns to users table
-- Run this SQL script to add password reset functionality

ALTER TABLE users 
ADD COLUMN IF NOT EXISTS resetToken VARCHAR(255) NULL,
ADD COLUMN IF NOT EXISTS resetTokenExpiry DATETIME NULL;

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_reset_token ON users(resetToken);











