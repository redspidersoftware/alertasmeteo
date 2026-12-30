/* Logger mínimo del frontend: las trazas de depuración (debug/info) solo se
   emiten en desarrollo mediante `import.meta.env.DEV`; los avisos y errores
   se mantienen siempre para diagnóstico en producción. Así no queda ningún
   `console.log` en el bundle de producción. */

type LogArgs = unknown[];

export const logger = {
    debug: (...args: LogArgs): void => {
        if (import.meta.env.DEV) console.log(...args);
    },
    info: (...args: LogArgs): void => {
        if (import.meta.env.DEV) console.info(...args);
    },
    warn: (...args: LogArgs): void => {
        console.warn(...args);
    },
    error: (...args: LogArgs): void => {
        console.error(...args);
    },
};
