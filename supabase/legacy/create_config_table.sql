-- Script para crear la tabla de parametrización (configuración)
-- Puedes ejecutar este código en el editor SQL de Supabase (SQL Editor)

CREATE TABLE IF NOT EXISTS public.app_config (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    key VARCHAR(255) NOT NULL UNIQUE,
    value JSONB NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index para búsquedas rápidas por clave
CREATE INDEX IF NOT EXISTS idx_app_config_key ON public.app_config(key);

-- Crear una función para actualizar automáticamente el 'updated_at'
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
   NEW.updated_at = NOW(); 
   RETURN NEW;
END;
$$ language 'plpgsql';

-- Crear el trigger para la tabla app_config
DROP TRIGGER IF EXISTS trg_app_config_updated_at ON public.app_config;
CREATE TRIGGER trg_app_config_updated_at
BEFORE UPDATE ON public.app_config
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- Habilitar RLS (Row Level Security) si es necesario (opcional)
-- ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

-- Insertar algunos valores de ejemplo (opcional)
-- INSERT INTO public.app_config (key, value, description) 
-- VALUES 
--     ('maintenance_mode', 'false'::jsonb, 'Activa o desactiva el modo mantenimiento de la app'),
--     ('default_language', '"es-ES"'::jsonb, 'Idioma por defecto de la aplicación');
