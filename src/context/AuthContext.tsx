import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { UserData } from '../types';
import { getUserProfile } from '../services/userService';

interface AuthContextType {
    user: UserData | null;
    /** Devuelve `null` si el login fue correcto o el mensaje real de error si falló. */
    login: (email: string, password: string) => Promise<string | null>;
    loginWithGoogle: () => Promise<void>;
    logout: () => Promise<void>;
    refreshProfile: () => Promise<void>;
    resetPassword: (email: string) => Promise<void>;
    updatePassword: (newPassword: string) => Promise<void>;
    /** true cuando Supabase notifica un enlace de recuperación de contraseña (PASSWORD_RECOVERY). */
    recoveryMode: boolean;
    clearRecoveryMode: () => void;
    /**
     * true mientras se restaura la sesión inicial (getSession + carga del perfil).
     * Evita el parpadeo de la pantalla de login en cada arranque de la app.
     */
    initializing: boolean;
    isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
    const [user, setUser] = useState<UserData | null>(null);
    const [recoveryMode, setRecoveryMode] = useState(false);
    // Sesión en restauración: la app muestra un splash en vez del login (sin parpadeo)
    const [initializing, setInitializing] = useState(true);

    const fetchProfile = async (uid: string, email: string, userMetadata?: Record<string, unknown>) => {
        console.log("Fetching profile for", uid);
        let profile = await getUserProfile(uid);
        if (!profile) {
            // Profile doesn't exist in public.users (e.g. Google OAuth signup). Let's create it automatically.
            const name = String(userMetadata?.full_name ?? userMetadata?.name ?? email.split('@')[0]);
            const defaultProfile = {
                id: uid,
                email: email,
                name: name,
                phone: '',
                postalCode: '28001', // default postal code
                language: 'es' as const,
                isVerified: true, // Google accounts are pre-verified
                preferredSeverities: ['yellow', 'orange', 'red', 'green'],
                preferredEventTypes: [],
                dailyForecast: true
            };

            try {
                const { error: dbError } = await supabase
                    .from('users')
                    .insert({
                        id: uid,
                        email: email,
                        name: defaultProfile.name,
                        phone: defaultProfile.phone,
                        postal_code: defaultProfile.postalCode,
                        language: defaultProfile.language,
                        is_verified: defaultProfile.isVerified,
                        preferred_severities: defaultProfile.preferredSeverities,
                        preferred_event_types: defaultProfile.preferredEventTypes,
                        daily_forecast: defaultProfile.dailyForecast
                    });

                if (!dbError) {
                    profile = defaultProfile;
                } else {
                    console.error("Error creating auto profile:", dbError.message);
                }
            } catch (err) {
                console.error("Exception creating auto profile:", err);
            }
        }

        if (profile) {
            setUser(profile);
        } else {
            // Fallback if profile doesn't exist yet and DB insert failed
            setUser({
                id: uid,
                email: email,
                name: String(userMetadata?.full_name ?? userMetadata?.name ?? 'User'),
                phone: '',
                postalCode: '',
                language: 'es',
                isVerified: false
            });
        }
    };

    const refreshProfile = async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
            await fetchProfile(session.user.id, session.user.email!, session.user.user_metadata);
        }
    };

    useEffect(() => {
        let active = true;
        // Solo se da por terminada la restauración cuando ya sabemos si hay
        // usuario (y su perfil está cargado) o si no hay sesión alguna.
        const finishInit = () => { if (active) setInitializing(false); };
        const loadAndFinish = (uid: string, email: string, metadata?: Record<string, unknown>) => {
            fetchProfile(uid, email, metadata)
                .catch(err => console.error('Error cargando el perfil:', err))
                .finally(finishInit);
        };

        // 1. Check active session
        supabase.auth.getSession().then(({ data: { session } }) => {
            if (!active) return;
            if (session?.user) {
                loadAndFinish(session.user.id, session.user.email!, session.user.user_metadata);
            } else {
                finishInit();
            }
        });

        // 2. Listen for changes
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'PASSWORD_RECOVERY') {
                // El usuario abrió el enlace de recuperación → mostrar formulario de nueva contraseña
                setRecoveryMode(true);
            }
            if (session?.user) {
                loadAndFinish(session.user.id, session.user.email!, session.user.user_metadata);
            } else {
                setUser(null);
                finishInit();
            }
        });

        return () => { active = false; subscription.unsubscribe(); };
    }, []);

    const login = async (email: string, password: string): Promise<string | null> => {
        const { error } = await supabase.auth.signInWithPassword({
            email: email,
            password: password,
        });

        if (error) {
            console.error("Login error:", error.message);
            // Devolvemos el mensaje real: "Email not confirmed" no es lo mismo que credenciales mal
            if (error.message === 'Email not confirmed') {
                return 'Tu correo aún no está confirmado. Revisa tu bandeja de entrada (y spam) y haz clic en el enlace de confirmación.';
            }
            if (error.message === 'Invalid login credentials') {
                return 'Credenciales incorrectas. Comprueba tu email y contraseña.';
            }
            if (/rate limit/i.test(error.message)) {
                return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
            }
            return error.message || 'Error al iniciar sesión. Inténtalo de nuevo.';
        }
        return null;
    };

    const loginWithGoogle = async (): Promise<void> => {
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: window.location.origin + '/nueva'
            }
        });
        if (error) {
            console.error("Google login error:", error.message);
            throw new Error(error.message);
        }
    };

    const logout = async () => {
        await supabase.auth.signOut();
        setUser(null);
    };

    const resetPassword = async (email: string): Promise<void> => {
        // 1) Supabase nativo (no depende del Worker externo)
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: window.location.origin + '/',
        });
        if (!error) return;

        // 2) Fallback: Worker de Cloudflare (plantilla de correo propia)
        console.warn('resetPasswordForEmail falló, probando el Worker:', error.message);
        const response = await fetch('https://aemet-supabase-service.alertasmeteo.workers.dev/api/send-recovery-email', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email }),
        });
        const data = await response.json();
        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Error al enviar el enlace de recuperación.');
        }
    };

    const clearRecoveryMode = () => setRecoveryMode(false);

    const updatePassword = async (newPassword: string): Promise<void> => {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) throw new Error(error.message);
    };

    return (
        <AuthContext.Provider value={{ user, login, loginWithGoogle, logout, refreshProfile, resetPassword, updatePassword, recoveryMode, clearRecoveryMode, initializing, isAuthenticated: !!user }}>
            {children}
        </AuthContext.Provider>
    );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used within an AuthProvider');
    return context;
};
