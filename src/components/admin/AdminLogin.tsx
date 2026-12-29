import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { BTN, Field } from './AdminUi';
import { AdminManual } from './AdminManual';
import { useAdmin } from './AdminContext';

export const AdminLogin = () => {
    const { username, setUsername, password, setPassword, loginLoading, loginError, manualOpen, setManualOpen, closeManual, handleLogin } = useAdmin();
            return (
            <div className="min-h-screen bg-canvas flex items-center justify-center p-5 font-['Hanken_Grotesk',sans-serif]">
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35 }} className="w-full max-w-[420px] flex flex-col gap-6">
                    <header className="flex flex-col items-center text-center gap-3">
                        <div className="w-16 h-16 bg-gradient-to-br from-brand to-brand-500 rounded-2xl flex items-center justify-center shadow-lg">
                            <span className="material-symbols-outlined text-white" style={{ fontSize: 34 }}>admin_panel_settings</span>
                        </div>
                        <h1 className="text-2xl font-extrabold text-brand-ink tracking-tight">Panel de Administración</h1>
                        <p className="text-sm text-ink-700">Acceso restringido · MeteoAlerta España</p>
                    </header>

                    <section className="bg-surface rounded-3xl shadow-xl border border-surface-2 p-6">
                        <form onSubmit={handleLogin} className="flex flex-col gap-4">
                            {loginError && (
                                <div className="bg-[var(--err-tint)] border border-[var(--err-border)] rounded-xl px-4 py-3 flex items-start gap-2">
                                    <span className="material-symbols-outlined text-[var(--err-ink)]" style={{ fontSize: 18 }}>error</span>
                                    <p className="text-xs text-[var(--err-ink)]">{loginError}</p>
                                </div>
                            )}
                            <Field label="Usuario">
                                <div className="relative group">
                                    <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">person</span>
                                    <input id="admin-user" type="text" required autoComplete="username" value={username} onChange={e => setUsername(e.target.value)}
                                        className="w-full h-12 pl-11 pr-4 rounded-xl border border-line bg-canvas text-sm outline-none transition-all focus:border-brand focus:ring-2 focus:ring-brand/20" placeholder="Tu usuario" />
                                </div>
                            </Field>
                            <Field label="Contraseña">
                                <div className="relative group">
                                    <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">lock</span>
                                    <input id="admin-pass" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}
                                        className="w-full h-12 pl-11 pr-4 rounded-xl border border-line bg-canvas text-sm outline-none transition-all focus:border-brand focus:ring-2 focus:ring-brand/20" placeholder="••••••••" />
                                </div>
                            </Field>
                            <button type="submit" disabled={loginLoading}
                                className={`${BTN} h-12 w-full mt-1 bg-gradient-to-r from-brand to-brand-500 text-white text-sm shadow-md hover:brightness-110`}>
                                {loginLoading
                                    ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    : <><span className="material-symbols-outlined" style={{ fontSize: 18 }}>login</span>Entrar al panel</>}
                            </button>
                        </form>
                    </section>
                    <div className="text-center flex items-center justify-center flex-wrap gap-x-4 gap-y-2">
                        <Link to="/" className="text-sm text-brand-ink font-bold hover:underline">← Volver a la app</Link>
                        <span className="text-ink-500" aria-hidden="true">·</span>
                        <button type="button" onClick={() => setManualOpen(true)}
                            className="text-sm text-brand-ink font-bold hover:underline flex items-center gap-1">
                            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>menu_book</span>
                            Ver el manual
                        </button>
                    </div>
                    <AnimatePresence>
                        {manualOpen && <AdminManual onClose={closeManual} />}
                    </AnimatePresence>
                </motion.div>
            </div>
        );
};
