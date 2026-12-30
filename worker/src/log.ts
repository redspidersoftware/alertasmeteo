/* ── Log estructurado: una línea JSON por evento, fácil de filtrar en
   Cloudflare → Workers → Logs / tail. Uso: log.info('cron', 'msg', { k: v })

   Además, TODOS los console.* existentes (llamadas repartidas por los
   módulos) se envuelven abajo para que salgan también como JSON: el
   wrapper extrae el prefijo [Tag] del mensaje como `scope`. La consola
   original se captura antes de envolver para que log.* no se re-envuelva. ── */

export type LogContext = Record<string, unknown>;

const rawConsole = {
    log: console.log.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
};

export function logEvent(level: 'info' | 'warn' | 'error', scope: string, message: string, ctx?: LogContext): void {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, scope, message, ...(ctx || {}) });
    if (level === 'error') rawConsole.error(line);
    else if (level === 'warn') rawConsole.warn(line);
    else rawConsole.log(line);
}

export const log = {
    info: (scope: string, message: string, ctx?: LogContext) => logEvent('info', scope, message, ctx),
    warn: (scope: string, message: string, ctx?: LogContext) => logEvent('warn', scope, message, ctx),
    error: (scope: string, message: string, ctx?: LogContext) => logEvent('error', scope, message, ctx),
};

function fmtArg(a: unknown): string {
    if (typeof a === 'string') return a;
    if (a instanceof Error) return a.message;
    if (a === null || a === undefined) return String(a);
    try { return JSON.stringify(a); } catch { return String(a); }
}

// Envuelve console.log/warn/error: mensaje JSON con scope = [Tag] del texto.
// Si el runtime no permite reasignar, cada método se queda en su sitio.
(function wrapConsole(): void {
    const wrap = (level: 'info' | 'warn' | 'error') =>
        (...args: unknown[]) => {
            const first = args.length ? fmtArg(args[0]) : '';
            const tag = first.match(/^\[([^\]]+)\]/);
            const scope = tag ? (tag[1] ?? '').trim().toLowerCase() : 'app';
            const rest = args.slice(1).map(fmtArg).filter(s => s.length > 0).join(' ');
            logEvent(level, scope, rest ? `${first} ${rest}` : first);
        };
    try { console.log = wrap('info'); } catch { /* solo lectura */ }
    try { console.warn = wrap('warn'); } catch { /* solo lectura */ }
    try { console.error = wrap('error'); } catch { /* solo lectura */ }
})();
