import { useState, useRef, useEffect } from 'react';
import { parseAudit, parseHours, parseLevels, errMsg } from './helpers';
import { ADMIN_USER_KEY, type AuditEntry } from './types';
import type { AdminLoaders } from './useAdminLoaders';

type Notify = (type: 'ok' | 'err' | 'warn', msg: string) => void;

export const EMPTY_CFG_DRAFT = {
    tgHours: '',
    tgLevels: ['red', 'orange'] as string[],
    aemetInterval: '15',
    aemetRetry: '2',
    dailyTime: '',
    supportEmail: '',
};

export interface ConfigDeps {
    callWorker: (body: Record<string, unknown>) => Promise<Record<string, unknown>>;
    notify: Notify;
    loaders: Pick<AdminLoaders, 'isFresh' | 'markLoaded' | 'beginLoad' | 'endLoad'>;
}

/** Dominio «Configuración» del panel: carga, borrador, guardado con rollback y auditoría. */
export function useAdminConfig({ callWorker, notify, loaders }: ConfigDeps) {
    const { isFresh, markLoaded, beginLoad, endLoad } = loaders;

    const [cfg, setCfg] = useState<Record<string, string>>({});
    const [cfgLoading, setCfgLoading] = useState(false);
    // Si la carga falla y `cfg` queda vacío, NO se pinta el formulario:
    // parecerían valores reales los del estado por defecto
    const [cfgError, setCfgError] = useState<string | null>(null);
    // Campos del borrador con cambios sin guardar (bloquean el auto-refresco)
    const [dirtyFields, setDirtyFields] = useState<Set<string>>(new Set());
    const [savingBlock, setSavingBlock] = useState<string | null>(null);
    const dirtyRef = useRef(false);
    useEffect(() => { dirtyRef.current = dirtyFields.size > 0; }, [dirtyFields]);
    const markDirty = (f: string) => setDirtyFields(prev => { const n = new Set(prev); n.add(f); return n; });
    const clearDirty = (fs: string[]) => setDirtyFields(prev => { const n = new Set(prev); fs.forEach(f => n.delete(f)); return n; });

    // C2 — borrador editable de la configuración (sin getElementById)
    const [cfgDraft, setCfgDraft] = useState(EMPTY_CFG_DRAFT);

    // C2 — rellena el borrador de configuración a partir de los valores cargados
    const syncCfgDraft = (c: Record<string, string>) => setCfgDraft({
        tgHours: parseHours(c.telegram_summary_hours ?? '', [9, 17]).join(', '),
        tgLevels: parseLevels(c.telegram_summary_levels ?? ''),
        aemetInterval: String(c.aemet_check_interval_minutes || '15'),
        aemetRetry: String(c.aemet_retry_delay_seconds || '2'),
        dailyTime: c.daily_forecast_time || '',
        supportEmail: c.support_email || '',
    });

    // Registro de auditoría: se encadena en serie para que dos acciones seguidas
    // no se pisen (antes cada entrada leía `cfg` en crudo y la segunda pisaba a
    // la primera porque ninguna esperaba a guardar la anterior)
    const auditRef = useRef<AuditEntry[] | null>(null);
    const auditChain = useRef<Promise<void>>(Promise.resolve());

    const loadConfig = async (force = false) => {
        if (isFresh('config') && !force) return;
        if (!beginLoad('config')) return;
        setCfgLoading(true);
        setCfgError(null);
        try {
            const data = await callWorker({ action: 'get-config' });
            const config = (data.config || {}) as Record<string, string>;
            setCfg(config);
            auditRef.current = parseAudit(config.admin_audit_log);
            // No pisamos el borrador si hay cambios sin guardar (p. ej. por auto-refresco)
            if (!dirtyRef.current) syncCfgDraft(config);
            markLoaded('config');
        } catch (err) {
            const msg = errMsg(err, 'Error cargando configuración');
            setCfgError(msg); notify('err', msg);
        }
        finally { setCfgLoading(false); endLoad('config'); }
    };

    /** Guarda una clave; devuelve true/false y avisa del error en pantalla. */
    const saveRawConfig = async (key: string, value: string) => {
        try {
            await callWorker({ action: 'save-config', key, value });
            setCfg(prev => ({ ...prev, [key]: value }));
            return true;
        } catch (err) {
            notify('err', `No se pudo guardar "${key}": ${errMsg(err, 'error de conexión')}`);
            return false;
        }
    };

    const logAudit = (what: string) => {
        const entry: AuditEntry = { t: new Date().toISOString(), who: sessionStorage.getItem(ADMIN_USER_KEY) || 'admin', what };
        auditChain.current = auditChain.current.then(async () => {
            const base = auditRef.current ?? parseAudit(cfg.admin_audit_log);
            const next = [entry, ...base].slice(0, 100);
            auditRef.current = next;
            await saveRawConfig('admin_audit_log', JSON.stringify(next));
        });
    };

    /**
     * Guarda un bloque de configuración con feedback (spinner + toast),
     * y si algo falla hace rollback de las claves ya escritas para no
     * dejar la configuración guardada a medias.
     */
    const saveConfigValues = async (
        entries: [string, string][],
        okMsg = '¡Guardado!',
        block?: string,
        dirtyKeys: string[] = [],
    ) => {
        if (block) setSavingBlock(block);
        const prev: Record<string, string> = {};
        const written: string[] = [];
        try {
            for (const [k, v] of entries) {
                prev[k] = cfg[k] ?? '';
                await callWorker({ action: 'save-config', key: k, value: v });
                written.push(k);
                setCfg(p => ({ ...p, [k]: v }));
            }
            clearDirty(dirtyKeys);
            logAudit(`Configuración actualizada: ${entries.map(e => e[0]).join(', ')}`);
            notify('ok', okMsg);
            return true;
        } catch (err) {
            // Rollback best-effort de lo que ya se había escrito
            for (const k of written) {
                try {
                    await callWorker({ action: 'save-config', key: k, value: prev[k] ?? '' });
                    setCfg(p => ({ ...p, [k]: prev[k] ?? '' }));
                } catch { /* sin red no hay rollback: se avisa abajo */ }
            }
            const saved = written.length > 0 ? ` Se revirtieron ${written.length} cambio${written.length > 1 ? 's' : ''}.` : '';
            notify('err', `${errMsg(err, 'Error al guardar')}.${saved}`);
            return false;
        } finally {
            if (block) setSavingBlock(null);
        }
    };

    /** Limpia el estado de configuración/auditoría al cerrar sesión. */
    const resetConfig = () => {
        setCfg({});
        setCfgDraft({ ...EMPTY_CFG_DRAFT, tgLevels: [...EMPTY_CFG_DRAFT.tgLevels] });
        setDirtyFields(new Set());
        setSavingBlock(null);
        setCfgError(null);
        auditRef.current = null;
        auditChain.current = Promise.resolve();
    };

    return {
        cfg, setCfg,
        cfgLoading, setCfgLoading, cfgError, setCfgError,
        dirtyFields, setDirtyFields, dirtyRef, markDirty, clearDirty,
        savingBlock, setSavingBlock,
        cfgDraft, setCfgDraft, syncCfgDraft,
        auditRef, auditChain, logAudit,
        loadConfig, saveRawConfig, saveConfigValues,
        resetConfig,
    };
}
