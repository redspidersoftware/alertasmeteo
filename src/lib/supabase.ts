import { createClient } from '@supabase/supabase-js';

/* Sin valores por defecto hardcodeados (deuda técnica: "claves con fallback").
   En dev y producción las variables son obligatorias: si faltan, `vite build`
   falla en `vite.config.ts` (así Vercel no publica un bundle roto) y aquí se
   lanza un error claro al arrancar. Solo en los tests (MODE=test) se usa un
   cliente dummy: las suites mockean las llamadas y no tocan la red. */
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if ((!supabaseUrl || !supabaseAnonKey) && import.meta.env.MODE !== 'test') {
    throw new Error(
        'Faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Configúralas en .env (ver ENVIRONMENT.md) '
        + 'y en Vercel → Settings → Environment Variables.',
    );
}

export const supabase = createClient(
    supabaseUrl || 'http://localhost',
    supabaseAnonKey || 'anon-key-solo-para-tests',
);
