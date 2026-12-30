# Guía de Despliegue - Alertas Meteorológicas AEMET

## Requisitos previos
✅ Proyecto de Supabase creado y configurado
✅ Esquema de la base de datos ejecutado (ver `supabase/migrations/README.md`)
✅ Variables de entorno configuradas

## Paso 1: Preparar el despliegue

### Compilar la aplicación
```bash
npm run build
```

Esto crea una compilación optimizada para producción en la carpeta `dist/`.

## Paso 2: Desplegar en Vercel (Recomendado - Plan gratuito)

### Opción A: Usando Vercel CLI
1. Instala Vercel CLI:
   ```bash
   npm install -g vercel
   ```

2. Despliega:
   ```bash
   vercel
   ```

3. Sigue las indicaciones y configura las variables de entorno cuando te lo solicite.

### Opción B: Usando el panel de Vercel
1. Ve a [vercel.com](https://vercel.com) e inicia sesión con GitHub
2. Haz clic en "Add New Project"
3. Importa tu repositorio Git (primero sube tu código a GitHub)
4. Configura las variables de entorno en el panel de Vercel:
   - `VITE_USE_MOCK` = `false` (para producción)
   - `VITE_SUPABASE_URL` = `https://ewfbpmlcbmkvedgbqfgj.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...` (tu clave completa)
   - *La API key de AEMET ya **no** es una variable del frontend: va en los secrets del Worker.*
5. Haz clic en "Deploy"

## Paso 3: Verificar el despliegue

1. Visita tu URL desplegada (por ejemplo, `https://tu-app.vercel.app`)
2. Prueba el registro de usuarios
3. Revisa el panel de Supabase para verificar que los datos se están guardando
4. Prueba el inicio y cierre de sesión

## Opciones de hosting alternativas

### Netlify (También gratuito)
1. Ve a [netlify.com](https://netlify.com)
2. Arrastra y suelta tu carpeta `dist/`
3. Configura las variables de entorno en Site Settings

### GitHub Pages (Solo estático - Sin lado servidor)
No se recomienda para esta aplicación, ya que necesita variables de entorno en tiempo de compilación.

## Notas importantes

- **Variables de entorno**: Nunca subas `.env` a Git. Añádelo a `.gitignore`.
- **RLS de Supabase**: Asegúrate de que las políticas de Row Level Security estén correctamente configuradas.
- **Verificación de email**: En producción, configura las plantillas de email de Supabase en Authentication > Email Templates.

## Solución de problemas

**Problema**: Errores de "Invalid API key"
- **Solución**: Verifica que las variables de entorno estén bien configuradas en el panel de Vercel/Netlify

**Problema**: Los usuarios no pueden registrarse
- **Solución**: Revisa los logs de Supabase y asegúrate de que la tabla `users` existe con las políticas correctas

**Problema**: La compilación falla
- **Solución**: Ejecuta `npm run build` en local primero para detectar cualquier error
