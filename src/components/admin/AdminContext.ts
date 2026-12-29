import { createContext, useContext } from 'react';
import type { useAdminState } from './useAdminState';

export type AdminState = ReturnType<typeof useAdminState>;

export const AdminContext = createContext<AdminState | null>(null);

export function useAdmin(): AdminState {
    const ctx = useContext(AdminContext);
    if (!ctx) throw new Error('useAdmin debe usarse dentro de AdminPage');
    return ctx;
}
