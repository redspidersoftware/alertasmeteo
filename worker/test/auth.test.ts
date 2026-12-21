import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import {
    hashPassword, verifyPassword, timingSafeEqualStr,
    createSessionToken, verifySessionToken,
    PASS_HASH_PREFIX, SESSION_TTL_SECONDS,
} from '../src/auth';
import type { Env } from '../src/env';

const SECRET = 'session-secret-de-prueba';

const env = {
    SUPABASE_URL: 'http://127.0.0.1:9', // Supabase inaccesible → la revocación se salta
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    SESSION_SECRET: SECRET,
} as Env;

describe('contraseñas del dashboard (hash HMAC con salt)', () => {
    it('hashPassword produce prefijo hmac-sha256$ y verifyPassword la valida', async () => {
        const hash = await hashPassword('mi-password-seguro', SECRET);
        expect(hash.startsWith(PASS_HASH_PREFIX)).toBe(true);
        expect(hash).not.toContain('mi-password-seguro');
        expect(await verifyPassword('mi-password-seguro', hash, SECRET)).toBe(true);
    });

    it('rechaza la contraseña equivocada y el hash de otro secreto', async () => {
        const hash = await hashPassword('correcta', SECRET);
        expect(await verifyPassword('incorrecta', hash, SECRET)).toBe(false);
        expect(await verifyPassword('correcta', hash, 'otro-secreto')).toBe(false);
    });

    it('cada hash es distinto (sal aleatoria)', async () => {
        const a = await hashPassword('x', SECRET);
        const b = await hashPassword('x', SECRET);
        expect(a).not.toBe(b);
    });
});

describe('timingSafeEqualStr', () => {
    it('compara igualdad sin atajos por longitud', () => {
        expect(timingSafeEqualStr('abc', 'abc')).toBe(true);
        expect(timingSafeEqualStr('abc', 'abd')).toBe(false);
        expect(timingSafeEqualStr('abc', 'abcd')).toBe(false);
        expect(timingSafeEqualStr('', '')).toBe(true);
    });
});

describe('tokens de sesión con caducidad', () => {
    it('createSessionToken → verifySessionToken acepta', async () => {
        const { token, expiresAt } = await createSessionToken('admin', SECRET);
        expect(expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000));
        expect(expiresAt - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(SESSION_TTL_SECONDS);
        expect(token.split('.')).toHaveLength(3);
        // el login monta la cookie como `usuario:token` (ver index.ts)
        expect(await verifySessionToken(`admin:${token}`, env)).toEqual({ ok: true });
    });

    it('rechaza token manipulado', async () => {
        const { token } = await createSessionToken('admin', SECRET);
        const [sig, iat, exp] = token.split('.');
        const otro = `${sig}.${iat}.${Number(exp) + 9999}`;
        const r = await verifySessionToken(`admin:${otro}`, env);
        expect(r.ok).toBe(false);
        expect(r.reason).toBe('firma inválida');
    });

    it('rechaza token caducado', async () => {
        const iat = Math.floor(Date.now() / 1000) - 100;
        const exp = Math.floor(Date.now() / 1000) - 10;
        const sig = createHmac('sha256', SECRET).update(`admin:${iat}:${exp}`).digest('base64');
        const r = await verifySessionToken(`admin:${sig}.${iat}.${exp}`, env);
        expect(r).toEqual({ ok: false, reason: 'caducado' });
    });

    it('rechaza firmas de otro secreto y tokens con formato antiguo', async () => {
        const iat = Math.floor(Date.now() / 1000);
        const exp = iat + 3600;
        const sig = createHmac('sha256', 'otro-secreto').update(`admin:${iat}:${exp}`).digest('base64');
        expect((await verifySessionToken(`admin:${sig}.${iat}.${exp}`, env)).reason).toBe('firma inválida');
        expect((await verifySessionToken('admin:legacytoken', env)).ok).toBe(false);
        expect((await verifySessionToken('legacytoken', env)).ok).toBe(false);
    });
});
