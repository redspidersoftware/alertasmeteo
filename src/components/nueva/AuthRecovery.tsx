import { useNueva } from './NuevaContext';
import { motion } from 'framer-motion';
import { AuthBackdrop } from '../AuthBackdrop';

export const RecoveryScreen = () => {
  const { clearRecoveryMode, authError, setAuthError, loading, newPassword, setNewPassword, newPasswordConfirm, setNewPasswordConfirm, handleRecoverySubmit } = useNueva();

  return (
          <motion.div
            key="recovery"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.4 }}
            className="relative overflow-hidden flex-grow flex flex-col items-center justify-center p-5 bg-canvas"
          >
            <AuthBackdrop />
            <main className="relative z-10 w-full max-w-[440px] flex flex-col gap-6">
              <header className="flex flex-col items-center text-center gap-3">
                <div className="w-20 h-20 rounded-xl bg-surface-2 flex items-center justify-center p-1 overflow-hidden shadow-sm">
                  <img alt="MeteoAlerta España Logo" width={1024} height={1024} className="w-full h-full object-contain" src="/logo.webp" />
                </div>
                <h1 className="text-2xl font-extrabold text-brand-ink tracking-tight">Establece tu nueva contraseña</h1>
                <p className="text-sm text-ink-700 max-w-[320px] mx-auto font-medium">
                  Has abierto un enlace de recuperación. Elige una contraseña nueva para tu cuenta.
                </p>
              </header>

              <section className="bg-surface login-card rounded-xl p-6">
                <form onSubmit={handleRecoverySubmit} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-ink ml-1" htmlFor="new-password">Nueva contraseña</label>
                    <input
                      className="w-full px-4 py-3 bg-canvas border border-line rounded-lg text-sm text-ink focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                      id="new-password"
                      autoComplete="new-password"
                      type="password"
                      placeholder="••••••••"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={6}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-ink ml-1" htmlFor="new-password-confirm">Repetir contraseña</label>
                    <input
                      className="w-full px-4 py-3 bg-canvas border border-line rounded-lg text-sm text-ink focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                      id="new-password-confirm"
                      autoComplete="new-password"
                      type="password"
                      placeholder="••••••••"
                      value={newPasswordConfirm}
                      onChange={(e) => setNewPasswordConfirm(e.target.value)}
                      required
                      minLength={6}
                    />
                  </div>

                  {authError && (
                    <div role="alert" className="bg-[var(--danger-tint)] border border-[rgb(var(--sev-red-rgb)/0.25)] p-3 rounded-lg flex items-start gap-2 text-[var(--danger-ink)] text-xs font-semibold">
                      <span className="material-symbols-outlined text-sm flex-shrink-0 mt-0.5" aria-hidden="true">error</span>
                      <p>{authError}</p>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 bg-brand text-white font-bold text-sm rounded-lg shadow-sm hover:bg-brand-500 transition-all active:scale-[0.98] flex justify-center items-center gap-2 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                  >
                    {loading ? (
                      <>
                        <span aria-hidden="true" className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span className="sr-only">Guardando contraseña…</span>
                      </>
                    ) : (
                      'Guardar contraseña'
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => { clearRecoveryMode(); setAuthError(null); }}
                    className="text-xs text-ink-500 hover:text-ink-700 font-semibold transition-colors bg-transparent border-none p-0 font-inherit cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    Cancelar
                  </button>
                </form>
              </section>
            </main>
          </motion.div>
  );
};

export const AuthLoadingScreen = () => {
  return (
          <motion.div
            key="auth-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="flex-grow flex flex-col items-center justify-center gap-4 bg-canvas p-5"
            role="status"
            aria-live="polite"
            aria-label="Cargando tu sesión"
          >
            <img alt="" width={64} height={64} className="w-16 h-16 rounded-xl object-contain opacity-80" src="/logo.webp" />
            <span aria-hidden="true" className="w-6 h-6 border-2 border-line border-t-brand rounded-full animate-spin" />
            <p className="text-xs font-bold text-ink-500">Cargando tu sesión…</p>
          </motion.div>
  );
};
