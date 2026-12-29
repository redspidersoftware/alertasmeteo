export type Tab = 'map' | 'info' | 'alertas' | 'settings';
export type AuthState = 'login' | 'register';

export interface SupportState { sending: boolean; ok: boolean; error: string | null }
export const IDLE_SUPPORT: SupportState = { sending: false, ok: false, error: null };
