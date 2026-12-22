/* ── Mensajes de error pensados para el cliente ──
   (mejora «`err.message` en crudo en los 500» de la revisión integral).

   Regla: **ningún 500 devuelve `err.message`**. Un error de Supabase, de
   Auth o del Worker puede filtrar detalles internos (SQL, rutas, nombres de
   secretos), así que solo se responde con mensajes escritos aquí a mano; el
   detalle real se queda en el log de la función. */

/** Error con mensaje intencionado para el cliente y su status HTTP. */
export class HttpError extends Error {
    readonly status: number

    constructor(message: string, status = 500) {
        super(message)
        this.name = 'HttpError'
        this.status = status
    }
}

/**
 * Convierte cualquier error en uno seguro para responder:
 * - `HttpError` → se respeta tal cual (mensaje propio + status).
 * - el resto (BD, Auth, red…) → mensaje genérico con status 500, y el
 *   detalle se registra en el log con el `scope` de la función.
 */
export function toHttpError(error: unknown, scope: string): HttpError {
    if (error instanceof HttpError) return error
    console.error(`[${scope}]`, error instanceof Error ? error.message : error)
    return new HttpError('Error interno. Inténtalo de nuevo en unos segundos.', 500)
}
