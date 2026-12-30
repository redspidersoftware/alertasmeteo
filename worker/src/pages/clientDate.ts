/* Helpers de fecha para los scripts inline (cliente) de las páginas HTML del
   panel del Worker. Se inyectan dentro del <script> de cada página para que
   todas formateen en Europe/Madrid con el mismo criterio que `src/date.ts`. */

export const PAGE_DATE_JS = `
const FMT_TZ = 'Europe/Madrid';
function fmtMadridDateTime(d) {
    if (!d) return '-';
    return new Date(d).toLocaleString('es-ES', {
        timeZone: FMT_TZ,
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
}
function fmtMadridDate(d) {
    if (!d) return '-';
    return new Date(d).toLocaleDateString('es-ES', {
        timeZone: FMT_TZ,
        day: '2-digit', month: '2-digit', year: 'numeric',
    });
}
function fmtMadridShort(d) {
    if (!d) return '-';
    return new Date(d).toLocaleString('es-ES', {
        timeZone: FMT_TZ,
        day: '2-digit', month: '2-digit',
        hour: '2-digit', minute: '2-digit',
    });
}
function fmtMadridTime(d) {
    return new Date(d).toLocaleTimeString('es-ES', { timeZone: FMT_TZ });
}
function fmtMadridClock(d) {
    return new Intl.DateTimeFormat('es-ES', {
        timeZone: FMT_TZ,
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: false,
    }).format(d);
}
`;
