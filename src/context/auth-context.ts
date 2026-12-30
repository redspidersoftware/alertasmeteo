import { createContext, useContext } from 'react';
import type { UserData } from '../types';

export interface AuthContextType {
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

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used within an AuthProvider');
    return context;
};
