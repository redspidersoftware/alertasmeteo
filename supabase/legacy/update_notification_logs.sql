-- Restructurar la tabla de registros de notificaciones para guardar por fecha, alerta y usuario
ALTER TABLE notification_logs 
ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE,
ADD COLUMN IF NOT EXISTS alert_id TEXT;

-- Crear índices para acelerar las consultas por usuario y por fecha
CREATE INDEX IF NOT EXISTS idx_notification_logs_user_id ON notification_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_notification_logs_alert_id ON notification_logs(alert_id);
CREATE INDEX IF NOT EXISTS idx_notification_logs_created_at ON notification_logs(created_at);

-- Actualizar el índice de unicidad para evitar envíos duplicados por usuario, tipo de canal y alerta
DROP INDEX IF EXISTS idx_notification_logs_dedup;
CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_logs_dedup
ON notification_logs (user_id, type, alert_id)
WHERE user_id IS NOT NULL AND alert_id IS NOT NULL;
