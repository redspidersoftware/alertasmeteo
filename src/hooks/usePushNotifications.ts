import { useState, useEffect, useCallback } from 'react';
import { logger } from '../utils/logger';

const WORKER_BASE_URL = 'https://aemet-supabase-service.alertasmeteo.workers.dev';

export type PushStatus = 'unsupported' | 'denied' | 'subscribed' | 'unsubscribed' | 'loading';

/** localStorage: usuario al que está asociada la suscripción push de este navegador. */
const LINKED_USER_KEY = 'meteoalerta-push-linked-user';

const readLinkedUser = (): string | null => {
    try { return localStorage.getItem(LINKED_USER_KEY); } catch { return null; }
};
const writeLinkedUser = (userId: string | null) => {
    try {
        if (userId) localStorage.setItem(LINKED_USER_KEY, userId);
        else localStorage.removeItem(LINKED_USER_KEY);
    } catch { /* localStorage bloqueado (modo privado): no impide operar */ }
};

interface UsePushNotificationsReturn {
    status: PushStatus;
    /** Mensaje legible del último fallo al activar/desactivar push (null si no hay). */
    error: string | null;
    subscribe: () => Promise<void>;
    unsubscribe: () => Promise<void>;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

export function usePushNotifications(userId: string | null): UsePushNotificationsReturn {
    const [status, setStatus] = useState<PushStatus>('loading');
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
            setStatus('unsupported');
            return;
        }
        if (Notification.permission === 'denied') {
            setStatus('denied');
            return;
        }
        // Check if already subscribed
        const timeout = setTimeout(() => {
            setStatus(prev => prev === 'loading' ? 'unsubscribed' : prev);
        }, 2000);

        navigator.serviceWorker.ready.then(async (reg) => {
            clearTimeout(timeout);
            const existing = await reg.pushManager.getSubscription();
            setStatus(existing ? 'subscribed' : 'unsubscribed');
        }).catch(() => {
            clearTimeout(timeout);
            setStatus('unsubscribed');
        });
    }, []);

    // Re-ligar la suscripción existente al usuario actual: si la cuenta cambia
    // (logout + login de otro usuario) la suscripción quedaba asociada en el
    // Worker al usuario anterior y las alertas se enviarían al equivocado.
    useEffect(() => {
        if (!userId) return undefined;
        let cancelled = false;
        (async () => {
            try {
                if (readLinkedUser() === userId) return; // ya vinculada a esta cuenta
                const reg = await navigator.serviceWorker.ready;
                const subscription = await reg.pushManager.getSubscription();
                if (!subscription || cancelled) return;
                const keys = subscription.toJSON().keys;
                const res = await fetch(`${WORKER_BASE_URL}/api/push-subscribe`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        endpoint: subscription.endpoint,
                        p256dh: keys?.p256dh,
                        auth: keys?.auth,
                        user_id: userId,
                    }),
                });
                if (!res.ok) throw new Error('No se pudo reasociar la suscripción en el servidor');
                if (!cancelled) {
                    writeLinkedUser(userId);
                    setStatus('subscribed');
                    logger.debug('[Push] Suscripción reasociada a la cuenta actual.');
                }
            } catch (e) {
                // Sin red o Worker caído: se reintentará en el próximo arranque
                logger.warn('[Push] No se pudo reasociar la suscripción:', e instanceof Error ? e.message : e);
            }
        })();
        return () => { cancelled = true; };
    }, [userId]);

    const subscribe = useCallback(async () => {
        if (!userId) {
            logger.warn('[Push] No user id, cannot subscribe.');
            setError('Inicia sesión para activar las notificaciones push.');
            return;
        }
        try {
            setStatus('loading');
            setError(null);

            if (!navigator.onLine) {
                setError('Sin conexión a internet: no se pueden activar las notificaciones push.');
                setStatus('unsubscribed');
                return;
            }

            // Request notification permission
            const permission = await Notification.requestPermission();
            if (permission !== 'granted') {
                setStatus(permission === 'denied' ? 'denied' : 'unsubscribed');
                return;
            }

            // Get VAPID public key from server
            const keyRes = await fetch(`${WORKER_BASE_URL}/api/push-public-key`);
            if (!keyRes.ok) throw new Error('Error al obtener la clave pública del servidor');
            const { publicKey } = await keyRes.json();

            // Subscribe via PushManager
            const reg = await navigator.serviceWorker.ready;
            const subscription = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource
            });

            const keys = subscription.toJSON().keys;

            // Save subscription to backend
            const saveRes = await fetch(`${WORKER_BASE_URL}/api/push-subscribe`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    endpoint: subscription.endpoint,
                    p256dh: keys?.p256dh,
                    auth: keys?.auth,
                    user_id: userId
                })
            });

            if (!saveRes.ok) throw new Error('No se pudo guardar la suscripción en el servidor');

            writeLinkedUser(userId);
            setStatus('subscribed');
            setError(null);
            logger.debug('[Push] Successfully subscribed to push notifications.');
        } catch (e) {
            const msg = e instanceof Error && e.message ? e.message : 'Error desconocido';
            logger.error('[Push] Error subscribing:', msg);
            // Antes el fallo era solo un console.error → el usuario veía el
            // interruptor en "desactivadas" sin saber qué había fallado.
            setError(`No se pudieron activar las notificaciones: ${msg}`);
            setStatus('unsubscribed');
        }
    }, [userId]);

    const unsubscribe = useCallback(async () => {
        try {
            setStatus('loading');
            setError(null);

            if (!navigator.onLine) {
                setError('Sin conexión a internet: no se pueden desactivar las notificaciones push.');
                setStatus('subscribed');
                return;
            }

            const reg = await navigator.serviceWorker.ready;
            const subscription = await reg.pushManager.getSubscription();

            if (subscription) {
                // Remove from server first
                await fetch(`${WORKER_BASE_URL}/api/push-unsubscribe`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ endpoint: subscription.endpoint })
                });
                // Then unsubscribe locally
                await subscription.unsubscribe();
            }

            writeLinkedUser(null);
            setStatus('unsubscribed');
            setError(null);
            logger.debug('[Push] Successfully unsubscribed from push notifications.');
        } catch (e) {
            const msg = e instanceof Error && e.message ? e.message : 'Error desconocido';
            logger.error('[Push] Error unsubscribing:', msg);
            setError(`No se pudieron desactivar las notificaciones: ${msg}`);
            setStatus('unsubscribed');
        }
    }, []);

    return { status, error, subscribe, unsubscribe };
}
