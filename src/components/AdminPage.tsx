import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { ConfirmDialog } from './admin/ConfirmDialog';
import type { Tab } from './admin/types';
import { BTN, inputCls, Field } from './admin/AdminUi';
import { RecipientPreview } from './admin/RecipientPreview';
import { AdminManual } from './admin/AdminManual';
import { formatClockTime, formatMadridClock } from '../utils/date';
import { AdminContext, useAdmin } from './admin/AdminContext';
import { useAdminState } from './admin/useAdminState';
import { AdminLogin } from './admin/AdminLogin';
import { GlobalSearch } from './admin/GlobalSearch';
import { PanelTab } from './admin/tabs/PanelTab';
import { AlertasTab } from './admin/tabs/AlertasTab';
import { LogsTab } from './admin/tabs/LogsTab';
import { UsuariosTab } from './admin/tabs/UsuariosTab';
import { CodigosTab } from './admin/tabs/CodigosTab';
import { MapaTab } from './admin/tabs/MapaTab';
import { ConfigTab } from './admin/tabs/ConfigTab';
import { TestsTab } from './admin/tabs/TestsTab';
import { UserDrawer } from './admin/UserDrawer';

/** Reloj de Madrid en vivo, aislado: evita re-renderizar el panel entero cada segundo. */
const MadridClock = () => {
    const [t, setT] = useState('--:--:--');
    useEffect(() => {
        const tick = () => setT(formatMadridClock(new Date()));
        tick();
        const iv = window.setInterval(tick, 1000);
        return () => window.clearInterval(iv);
    }, []);
    return <span className="font-mono">{t}</span>;
};

const AdminShell = () => {
    const { token, darkMode, toggleDarkMode, tab, toast, users, postal, postalProgress, postalModal, setPostalModal, postalSaving, selUser, setSelUser, gOpen, setGOpen, autoRefresh, setAutoRefresh, lastRefresh, previewAlert, setPreviewAlert, confirmReq, postalModalRef, previewRef, manualOpen, setManualOpen, closeManual, savePostal, uniqueZones, uniqueProvinces, logout, goto, refreshCurrent, downServices, useManualZone } = useAdmin();

    if (!token) return <AdminLogin />;

    const TABS: [Tab, string, string][] = [
        ['panel', 'space_dashboard', 'Panel'],
        ['alertas', 'warning', 'Alertas'],
        ['notificaciones', 'notifications', 'Notificaciones'],
        ['usuarios', 'group', 'Usuarios'],
        ['codigos', 'pin_drop', 'Códigos Postales'],
        ['mapa', 'map', 'Mapa Alertas'],
        ['config', 'tune', 'Configuración'],
        ['tests', 'science', 'Tests'],
    ];

    return (
        <div className="min-h-screen bg-canvas font-['Hanken_Grotesk',sans-serif] text-ink">
            {/* Header */}
            <header className="bg-gradient-to-r from-brand to-brand-500 text-white px-4 sm:px-7 py-3.5 flex justify-between items-center shadow-md sticky top-0 z-30">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0 backdrop-blur">
                        <span className="material-symbols-outlined" style={{ fontSize: 22 }} aria-hidden="true">admin_panel_settings</span>
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-base font-extrabold leading-tight truncate">Panel de Administración</h1>
                        <p className="text-xs text-white leading-tight">MeteoAlerta España · <span className="font-mono"><MadridClock /></span></p>
                    </div>
                </div>
                {<GlobalSearch mobile={false} />}
                <div className="flex items-center gap-2 flex-shrink-0">
                    <button type="button" onClick={() => setGOpen(p => !p)} aria-label={gOpen ? 'Cerrar buscador' : 'Buscar en el panel'} aria-expanded={gOpen} title="Buscar"
                        className="md:hidden flex items-center bg-white/15 hover:bg-white/25 px-2.5 py-2 rounded-xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">{gOpen ? 'close' : 'search'}</span>
                    </button>
                    <button type="button" onClick={toggleDarkMode}
                        aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                        title={darkMode ? 'Modo claro' : 'Modo oscuro'}
                        className="flex items-center bg-white/15 hover:bg-white/25 px-2.5 py-2 rounded-xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">{darkMode ? 'light_mode' : 'dark_mode'}</span>
                    </button>
                    {downServices.length > 0 && (
                        <button type="button" onClick={() => goto('panel')}
                            aria-label={`${downServices.length} servicio${downServices.length > 1 ? 's' : ''} caído${downServices.length > 1 ? 's' : ''}: ${downServices.map(s => s.label).join(', ')}. Ir al panel`}
                            title={`${downServices.length} servicios caídos: ${downServices.map(s => s.label).join(', ')}`}
                            className="flex items-center gap-1.5 bg-red-500/90 hover:bg-red-500 px-2.5 py-2 rounded-xl text-xs font-extrabold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                            <span className="material-symbols-outlined animate-pulse" style={{ fontSize: 16 }} aria-hidden="true">error</span>
                            <span aria-hidden="true" className="hidden sm:inline">{downServices.length} caído{downServices.length > 1 ? 's' : ''}</span>
                        </button>
                    )}
                    <button type="button" onClick={refreshCurrent} aria-label="Actualizar datos de la pestaña actual" title="Actualizar datos de la pestaña actual"
                        className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 px-3 py-2 rounded-xl text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">refresh</span><span aria-hidden="true" className="hidden sm:inline">Actualizar</span>
                    </button>
                    <button type="button" onClick={() => setAutoRefresh(p => !p)} aria-pressed={autoRefresh}
                        aria-label={autoRefresh ? 'Auto-actualización activada' : 'Auto-actualización desactivada'}
                        title={autoRefresh
                            ? `Auto-activado${lastRefresh ? ` · última recarga ${formatClockTime(lastRefresh)}` : ''} — pulsa para desactivar`
                            : 'Auto-refresco desactivado — pulsa para activarlo cada 2 min'}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${autoRefresh
                            ? 'bg-white/25 hover:bg-white/35 text-white'
                            : 'bg-white/10 hover:bg-white/20 text-white'}`}>
                        <span aria-hidden="true" className={`w-2 h-2 rounded-full flex-shrink-0 ${autoRefresh ? 'bg-green-300 animate-pulse' : 'bg-white/40'}`} />
                        <span aria-hidden="true" className="hidden sm:inline">Auto</span>
                    </button>
                    <button type="button" onClick={() => setManualOpen(true)} aria-label="Manual del administrador" title="Manual del administrador (cómo usar el panel)"
                        className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 px-3 py-2 rounded-xl text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">menu_book</span><span aria-hidden="true" className="hidden sm:inline">Manual</span>
                    </button>
                    <button type="button" onClick={() => logout()} aria-label="Cerrar sesión en el panel"
                        className="flex items-center gap-1.5 bg-white/10 hover:bg-white/25 text-white px-3 py-2 rounded-xl text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">logout</span><span aria-hidden="true" className="hidden sm:inline">Salir</span>
                    </button>
                </div>
            </header>

            {/* Buscador global (versión móvil) */}
            {gOpen && <GlobalSearch mobile={true} />}

            {/* Cierre del buscador global */}
            {gOpen && (
                <div className="fixed inset-0 z-10" onMouseDown={() => setGOpen(false)} aria-hidden="true" />
            )}

            {/* Tabs */}
            <div className="sticky top-[68px] z-20 bg-canvas/95 backdrop-blur border-b border-line/30">
                <div className="max-w-7xl mx-auto px-3 sm:px-7">
                    <div className="flex gap-1.5 py-2.5 overflow-x-auto" role="tablist" aria-label="Secciones del panel"
                        onKeyDown={(e) => {
                            const ids = TABS.map(([id]) => id);
                            const current = ids.indexOf(tab);
                            let next = -1;
                            if (e.key === 'ArrowRight') next = (current + 1) % ids.length;
                            else if (e.key === 'ArrowLeft') next = (current - 1 + ids.length) % ids.length;
                            else if (e.key === 'Home') next = 0;
                            else if (e.key === 'End') next = ids.length - 1;
                            if (next < 0) return;
                            e.preventDefault();
                            const nextId = ids[next];
                            if (!nextId) return;
                            goto(nextId);
                            window.requestAnimationFrame(() => document.getElementById(`tab-${nextId}`)?.focus());
                        }}>
                        {TABS.map(([id, icon, label]) => (
                            <button key={id} type="button" onClick={() => goto(id)} role="tab"
                                id={`tab-${id}`} aria-controls="admin-tabpanel" aria-selected={tab === id}
                                tabIndex={tab === id ? 0 : -1}
                                className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${tab === id
                                    ? 'bg-brand text-white shadow-md shadow-brand/25'
                                    : 'text-ink-500 hover:bg-surface hover:text-brand-ink border border-transparent hover:border-line/40'}`}>
                                <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">{icon}</span>
                                <span>{label}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Toast */}
            <AnimatePresence>
                {toast && (
                    <motion.div initial={{ opacity: 0, y: -14, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -14, scale: .96 }}
                        role={toast.type === 'err' ? 'alert' : 'status'} aria-live={toast.type === 'err' ? 'assertive' : 'polite'}
                        className="fixed top-20 right-4 z-50 max-w-[320px]">
                        <div className={`flex items-start gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-bold ${toast.type === 'ok'
                            ? 'bg-[var(--ok-tint)] border-[var(--ok-border)] text-[var(--ok-ink)]'
                            : toast.type === 'warn'
                                ? 'bg-[var(--warn-tint)] border-[var(--warn-border)] text-[var(--warn-ink)]'
                                : 'bg-[var(--err-tint)] border-[var(--err-border)] text-[var(--err-ink)]'}`}>
                            <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">
                                {toast.type === 'ok' ? 'check_circle' : toast.type === 'warn' ? 'warning' : 'error'}
                            </span>
                            <span>{toast.msg}</span>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Diálogo de confirmación (sustituye a window.confirm) */}
            <ConfirmDialog request={confirmReq} />

            {/* Contenido */}
            <main className="max-w-7xl mx-auto p-4 sm:p-7">
                <AnimatePresence mode="wait">
                    <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: .2 }} role="tabpanel" id="admin-tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={0}>
                        {tab === 'panel' && <PanelTab />}
                        {tab === 'alertas' && <AlertasTab />}
                        {tab === 'notificaciones' && <LogsTab />}
                        {tab === 'usuarios' && <UsuariosTab />}
                        {tab === 'codigos' && <CodigosTab />}
                        {tab === 'mapa' && <MapaTab />}
                        {tab === 'config' && <ConfigTab />}
                        {tab === 'tests' && <TestsTab />}
                    </motion.div>
                </AnimatePresence>

                <div className="text-center mt-8">
                    <Link to="/" className="text-sm text-brand-ink font-bold hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">← Volver a la app</Link>
                </div>
            </main>

            {/* Modal código postal */}
            <AnimatePresence>
                {postalModal && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                        onClick={e => { if (e.target === e.currentTarget) setPostalModal(null); }}>
                        <motion.div ref={postalModalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="postal-modal-title"
                            initial={{ scale: .94, y: 14 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .94, y: 14 }}
                            className="w-full max-w-md bg-surface rounded-3xl shadow-2xl overflow-hidden outline-none">
                            <div className="px-6 py-5 bg-gradient-to-r from-brand to-brand-500 text-white flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                    <span className="material-symbols-outlined" style={{ fontSize: 22 }} aria-hidden="true">{postalModal.isNew ? 'add_circle' : 'edit'}</span>
                                    <h3 id="postal-modal-title" className="font-extrabold">{postalModal.isNew ? 'Nuevo código postal' : `Editar ${postalModal.cp}`}</h3>
                                </div>
                                <button type="button" onClick={() => setPostalModal(null)} aria-label="Cerrar" className="hover:bg-white/20 rounded-lg p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                                    <span className="material-symbols-outlined" style={{ fontSize: 20 }} aria-hidden="true">close</span>
                                </button>
                            </div>
                            <div className="p-6 flex flex-col gap-4">
                                <Field label="Código postal" htmlFor="postal-cp">
                                    <input id="postal-cp" type="text" maxLength={5} value={postalModal.cp} onChange={e => setPostalModal(m => m && { ...m, cp: e.target.value })}
                                        placeholder="Ej: 28001" className={`${inputCls} font-mono`} />
                                </Field>
                                <Field label="Zona AEMET" htmlFor={useManualZone ? 'postal-zone' : 'postal-zone-select'}>
                                    {useManualZone ? (
                                        <div className="flex gap-2">
                                            <input id="postal-zone" type="text" list="aemet-zones" value={postalModal.zone} autoFocus
                                                onChange={e => setPostalModal(m => m && { ...m, zone: e.target.value })}
                                                placeholder="Ej: Costa de A Mariña" className={`${inputCls} flex-1`} />
                                            <button type="button"
                                                onClick={() => setPostalModal(m => m && ({
                                                    ...m,
                                                    customZone: false,
                                                    zone: m.zone && uniqueZones.includes(m.zone) ? m.zone : '',
                                                }))}
                                                title="Volver al desplegable de zonas"
                                                aria-label="Volver al desplegable de zonas"
                                                className="h-11 px-3 rounded-xl border border-line bg-canvas text-ink-700 hover:border-brand/60 hover:text-brand-ink transition-all flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                                                <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">list</span>
                                            </button>
                                        </div>
                                    ) : (
                                        <select id="postal-zone-select" value={postalModal.zone}
                                            onChange={e => {
                                                if (e.target.value === '__custom__') {
                                                    setPostalModal(m => m && { ...m, customZone: true });
                                                } else {
                                                    setPostalModal(m => m && { ...m, zone: e.target.value });
                                                }
                                            }}
                                            className={`${inputCls} cursor-pointer`}>
                                            <option value="" disabled>Selecciona una zona AEMET…</option>
                                            {uniqueZones.map(z => <option key={z} value={z}>{z}</option>)}
                                            <option value="__custom__">✎ Escribir una zona que no aparece…</option>
                                        </select>
                                    )}
                                    <datalist id="aemet-zones">{uniqueZones.map(z => <option key={z} value={z} />)}</datalist>
                                    {uniqueZones.length > 0 && (
                                        <p className="text-[11px] text-ink-500 mt-1">{uniqueZones.length} zonas disponibles en la base{postalModal.zone && !useManualZone ? ` · seleccionada: ${postalModal.zone}` : ''}</p>
                                    )}
                                </Field>
                                <Field label="Provincia" htmlFor="postal-prov">
                                    <input id="postal-prov" type="text" list="aemet-prov" value={postalModal.prov}
                                        onChange={e => setPostalModal(m => m && { ...m, prov: e.target.value })}
                                        placeholder="Ej: Madrid" className={inputCls} />
                                    <datalist id="aemet-prov">{uniqueProvinces.map(z => <option key={z} value={z} />)}</datalist>
                                </Field>
                                <div className="flex gap-3 pt-1">
                                    <button type="button" onClick={() => setPostalModal(null)}
                                        className={`${BTN} flex-1 h-11 bg-surface-3 text-ink-700 hover:bg-surface-2`}>Cancelar</button>
                                    <button type="button" onClick={savePostal} disabled={postalSaving} aria-busy={postalSaving}
                                        className={`${BTN} flex-1 h-11 bg-gradient-to-r from-brand to-brand-500 text-white shadow hover:brightness-110`}>
                                        {postalSaving ? 'Guardando...' : 'Guardar'}
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Modal preview de destinatarios (A1) */}
            <AnimatePresence>
                {previewAlert && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
                        onClick={e => { if (e.target === e.currentTarget) setPreviewAlert(null); }}>
                        <motion.div ref={previewRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="preview-modal-title"
                            initial={{ scale: .94, y: 14 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .94, y: 14 }}
                            className="w-full max-w-2xl max-h-[85vh] overflow-y-auto bg-surface rounded-3xl shadow-2xl outline-none">
                            <div className="px-5 py-4 bg-gradient-to-r from-brand to-brand-500 text-white flex items-start justify-between gap-3 sticky top-0 z-10">
                                <div className="min-w-0">
                                    <h3 id="preview-modal-title" className="font-extrabold leading-tight truncate">Destinatarios de la alerta</h3>
                                    <p className="text-xs text-white truncate">{previewAlert.event} · {previewAlert.area_desc || 'España'}</p>
                                </div>
                                <button type="button" onClick={() => setPreviewAlert(null)} aria-label="Cerrar" className="hover:bg-white/20 rounded-lg p-1 transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                                    <span className="material-symbols-outlined" style={{ fontSize: 20 }} aria-hidden="true">close</span>
                                </button>
                            </div>
                            <div className="p-5">
                                <RecipientPreview
                                    alert={previewAlert}
                                    postal={postal}
                                    users={users}
                                    loadingPostal={postalProgress.loading}
                                    onMapCp={zone => {
                                        setPreviewAlert(null);
                                        setPostalModal({ cp: '', zone, prov: '', isNew: true });
                                    }}
                                />
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Ficha de usuario (drawer) */}
            <AnimatePresence>
                {selUser && (
                    <div className="fixed inset-0 z-40">
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-black/45" onMouseDown={() => setSelUser(null)} aria-hidden="true" />
                        <UserDrawer />
                    </div>
                )}
            </AnimatePresence>

            {/* Manual del administrador (MANUAL_ADMIN.md) */}
            <AnimatePresence>
                {manualOpen && <AdminManual onClose={closeManual} />}
            </AnimatePresence>
        </div>
    );

};

export const AdminPage = () => {
    const state = useAdminState();
    return (
        <AdminContext.Provider value={state}>
            <AdminShell />
        </AdminContext.Provider>
    );
};
