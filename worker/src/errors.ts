/** Extrae un mensaje legible de cualquier valor lanzado/capturado.
 *  Necesario con `useUnknownInCatchVariables` (catch tipa `unknown`). */
export function errMsg(err: unknown): string {
    if (err instanceof Error) return err.message;
    if (typeof err === 'string') return err;
    if (err && typeof err === 'object' && 'message' in err) {
        const m = (err as { message?: unknown }).message;
        if (typeof m === 'string') return m;
        if (m !== undefined && m !== null) return String(m);
    }
    return String(err);
}
