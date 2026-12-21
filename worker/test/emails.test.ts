import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { getMailTransport, buildUnsubscribeUrl } from '../src/emails';
import type { Env } from '../src/env';

const SECRET = 'secreto-de-prueba-0123456789abcdef';
const EMAIL = 'Usuario@Ejemplo.com';

const envCon = (extra: Partial<Env> = {}): Env => ({
    SUPABASE_URL: 'http://127.0.0.1:9',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    AEMET_API_KEY: '',
    TELEGRAM_BOT_TOKEN: '',
    TELEGRAM_CHAT_ID: '',
    GMAIL_USER: 'user@gmail.com',
    GMAIL_PASS: 'pass',
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: '',
    UNSUBSCRIBE_SECRET: SECRET,
    ...extra,
} as Env);

describe('getMailTransport', () => {
    it('devuelve un transportador Gmail reutilizable con timeouts', () => {
        const t = getMailTransport(envCon()) as unknown as {
            sendMail: (...args: unknown[]) => void;
            transporter?: {
                name?: string;
                options?: {
                    service?: string;
                    auth?: { user?: string };
                    connectionTimeout?: number;
                    socketTimeout?: number;
                };
            };
        };
        expect(typeof t.sendMail).toBe('function');
        expect(t.transporter?.name).toBe('SMTP');
        expect(t.transporter?.options?.service).toBe('gmail');
        expect(t.transporter?.options?.auth?.user).toBe('user@gmail.com');
        expect(t.transporter?.options?.connectionTimeout).toBe(15000);
        expect(t.transporter?.options?.socketTimeout).toBe(15000);
    });
});

describe('buildUnsubscribeUrl: link de baja con token firmado y caducidad', () => {
    it('genera token con formato <hex>.<exp> verificable con HMAC', async () => {
        const url = await buildUnsubscribeUrl(EMAIL, envCon());
        expect(url.startsWith(`https://alertasmeteo.vercel.app/unsubscribe?email=${encodeURIComponent(EMAIL)}`)).toBe(true);

        const token = new URL(url).searchParams.get('token')!;
        expect(token).toMatch(/^[0-9a-f]{64}\.\d+$/);

        const [sig, expStr] = token.split('.');
        const exp = Number(expStr);
        const now = Math.floor(Date.now() / 1000);
        // caduca a 90 días (±1 h de margen)
        expect(exp).toBeGreaterThan(now + 89 * 86400);
        expect(exp).toBeLessThan(now + 91 * 86400);

        // la firma cubre el email normalizado y la caducidad
        const esperado = createHmac('sha256', SECRET)
            .update(`${EMAIL.toLowerCase().trim()}|${exp}`)
            .digest('hex');
        expect(sig).toBe(esperado);
    });

    it('es determinista: mismo email en el mismo segundo → mismo token', async () => {
        const a = await buildUnsubscribeUrl(EMAIL, envCon());
        const b = await buildUnsubscribeUrl(EMAIL, envCon());
        expect(a).toBe(b);
    });

    it('sin UNSUBSCRIBE_SECRET devuelve el link sin token (fallback al formulario)', async () => {
        const url = await buildUnsubscribeUrl(EMAIL, envCon({ UNSUBSCRIBE_SECRET: undefined }));
        expect(url).not.toContain('token=');
        expect(url).toContain('email=');
    });

    it('diferentes emails firman diferente', async () => {
        const a = await buildUnsubscribeUrl('a@x.com', envCon());
        const b = await buildUnsubscribeUrl('b@x.com', envCon());
        expect(new URL(a).searchParams.get('token')!.split('.')[0])
            .not.toBe(new URL(b).searchParams.get('token')!.split('.')[0]);
    });
});
