import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
    type AuthCallback = (event: string, session: unknown) => void;
    const state: { authCallback: AuthCallback | null; signInError: { message: string } | null } = {
        authCallback: null,
        signInError: null,
    };
    const supabase = {
        auth: {
            getSession: vi.fn(async () => ({ data: { session: null } })),
            onAuthStateChange: vi.fn((cb: AuthCallback) => {
                state.authCallback = cb;
                return { data: { subscription: { unsubscribe: vi.fn() } } };
            }),
            signInWithPassword: vi.fn(async () => ({ error: state.signInError })),
            signInWithOAuth: vi.fn(async () => ({ error: null })),
            signOut: vi.fn(async () => ({ error: null })),
            resetPasswordForEmail: vi.fn(async () => ({ error: null })),
            updateUser: vi.fn(async () => ({ error: null })),
        },
        from: vi.fn(() => ({ insert: vi.fn(async () => ({ error: null })) })),
    };
    return { state, supabase, getUserProfile: vi.fn(async () => null) };
});

vi.mock('../lib/supabase', () => ({ supabase: mocks.supabase }));
vi.mock('../services/userService', () => ({ getUserProfile: mocks.getUserProfile }));

import { AuthProvider } from './AuthContext';
import { useAuth } from './auth-context';

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;

describe('AuthContext', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.state.authCallback = null;
        mocks.state.signInError = null;
        mocks.getUserProfile.mockResolvedValue(null);
        mocks.supabase.auth.getSession.mockResolvedValue({ data: { session: null } } as never);
    });

    it('termina la inicialización sin sesión', async () => {
        const { result } = renderHook(() => useAuth(), { wrapper });
        await waitFor(() => expect(result.current.initializing).toBe(false));
        expect(result.current.user).toBeNull();
        expect(result.current.isAuthenticated).toBe(false);
    });

    it('carga el perfil de la sesión activa', async () => {
        mocks.supabase.auth.getSession.mockResolvedValue({
            data: { session: { user: { id: 'u1', email: 'a@b.es', user_metadata: {} } } },
        } as never);
        mocks.getUserProfile.mockResolvedValue({
            id: 'u1', email: 'a@b.es', name: 'Ana', phone: '', postalCode: '28001',
            language: 'es', isVerified: true,
        } as never);
        const { result } = renderHook(() => useAuth(), { wrapper });
        await waitFor(() => expect(result.current.initializing).toBe(false));
        expect(result.current.user?.name).toBe('Ana');
        expect(result.current.isAuthenticated).toBe(true);
    });

    it('login devuelve el mensaje real de cada error', async () => {
        const { result } = renderHook(() => useAuth(), { wrapper });
        await waitFor(() => expect(result.current.initializing).toBe(false));

        mocks.state.signInError = { message: 'Email not confirmed' };
        await expect(result.current.login('a@b.es', 'x')).resolves.toMatch(/aún no está confirmado/);

        mocks.state.signInError = { message: 'Invalid login credentials' };
        await expect(result.current.login('a@b.es', 'x')).resolves.toMatch(/Credenciales incorrectas/);

        mocks.state.signInError = { message: 'Rate limit exceeded' };
        await expect(result.current.login('a@b.es', 'x')).resolves.toMatch(/Demasiados intentos/);

        mocks.state.signInError = { message: 'Error raro' };
        await expect(result.current.login('a@b.es', 'x')).resolves.toBe('Error raro');

        mocks.state.signInError = null;
        await expect(result.current.login('a@b.es', 'x')).resolves.toBeNull();
    });

    it('PASSWORD_RECOVERY activa recoveryMode y clearRecoveryMode lo apaga', async () => {
        const { result } = renderHook(() => useAuth(), { wrapper });
        await waitFor(() => expect(result.current.initializing).toBe(false));

        act(() => mocks.state.authCallback?.('PASSWORD_RECOVERY', null));
        expect(result.current.recoveryMode).toBe(true);

        act(() => result.current.clearRecoveryMode());
        expect(result.current.recoveryMode).toBe(false);
    });

    it('logout limpia el usuario', async () => {
        const { result } = renderHook(() => useAuth(), { wrapper });
        await waitFor(() => expect(result.current.initializing).toBe(false));

        act(() => mocks.state.authCallback?.('SIGNED_IN', {
            user: { id: 'u1', email: 'a@b.es', user_metadata: { full_name: 'Ana' } },
        }));
        await waitFor(() => expect(result.current.user?.id).toBe('u1'));

        await act(async () => { await result.current.logout(); });
        expect(mocks.supabase.auth.signOut).toHaveBeenCalled();
        expect(result.current.user).toBeNull();
    });

    it('resetPassword usa el Worker como fallback si Supabase falla', async () => {
        mocks.supabase.auth.resetPasswordForEmail.mockResolvedValueOnce({
            error: { message: 'smtp caído' },
        } as never);
        const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
        vi.stubGlobal('fetch', fetchMock);

        const { result } = renderHook(() => useAuth(), { wrapper });
        await waitFor(() => expect(result.current.initializing).toBe(false));

        await act(async () => { await result.current.resetPassword('a@b.es'); });
        expect(fetchMock).toHaveBeenCalledWith(
            'https://aemet-supabase-service.alertasmeteo.workers.dev/api/send-recovery-email',
            expect.objectContaining({ method: 'POST' }),
        );
        vi.unstubAllGlobals();
    });

    it('resetPassword lanza error si el fallback del Worker también falla', async () => {
        mocks.supabase.auth.resetPasswordForEmail.mockResolvedValueOnce({
            error: { message: 'smtp caído' },
        } as never);
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: false, json: async () => ({ success: false, message: 'Worker caído' }),
        })));

        const { result } = renderHook(() => useAuth(), { wrapper });
        await waitFor(() => expect(result.current.initializing).toBe(false));

        await expect(result.current.resetPassword('a@b.es')).rejects.toThrow('Worker caído');
        vi.unstubAllGlobals();
    });

    it('updatePassword lanza el error de Supabase', async () => {
        mocks.supabase.auth.updateUser.mockResolvedValueOnce({ error: { message: 'débil' } } as never);
        const { result } = renderHook(() => useAuth(), { wrapper });
        await waitFor(() => expect(result.current.initializing).toBe(false));
        await expect(result.current.updatePassword('123')).rejects.toThrow('débil');
    });
});
