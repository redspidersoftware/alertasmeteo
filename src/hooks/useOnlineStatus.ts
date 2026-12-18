import { useState, useEffect } from 'react';

/**
 * Estado de la conexión a internet del dispositivo.
 *
 * Devuelve `true` mientras haya red y cambia a `false` cuando el navegador
 * dispara el evento `offline` (y vuelta a `true` con `online`). Se usa para
 * mostrar un aviso global y para evitar envíos que fallarían sin red
 * (login, registro, guardar ajustes, suscribir push…).
 */
export function useOnlineStatus(): boolean {
    const [online, setOnline] = useState(() =>
        typeof navigator === 'undefined' ? true : navigator.onLine
    );

    useEffect(() => {
        const handleOnline = () => setOnline(true);
        const handleOffline = () => setOnline(false);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    return online;
}
