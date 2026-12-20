-- Fix: Add alert_id column to notification_logs to prevent duplicate notifications
-- Run this in your Supabase SQL editor

ALTER TABLE notification_logs
ADD COLUMN IF NOT EXISTS alert_id TEXT;

-- Create a unique index to prevent duplicate (type, recipient, alert_id) combinations
-- Uses a partial index that ignores rows where alert_id is NULL (old rows)
CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_logs_dedup
ON notification_logs (type, recipient, alert_id)
WHERE alert_id IS NOT NULL;
