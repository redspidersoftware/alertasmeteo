-- Create notification_logs table to track daily alerts
CREATE TABLE IF NOT EXISTS notification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type TEXT NOT NULL, -- 'email', 'whatsapp'
    recipient TEXT NOT NULL, -- email or phone
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Index for faster daily queries
CREATE INDEX IF NOT EXISTS idx_notification_logs_created_at ON notification_logs(created_at);
