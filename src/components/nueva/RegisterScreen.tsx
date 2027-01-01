import { useNueva } from './NuevaContext';
import { motion } from 'framer-motion';
import { AuthBackdrop } from '../AuthBackdrop';

export const RegisterScreen = () => {
  const { setShowToSModal, setShowPrivacyModal, setAuthState, authError, setAuthError, loading, regName, setRegName, regEmail, setRegEmail, regPostalCode, setRegPostalCode, regPassword, setRegPassword, regConfirmPassword, setRegConfirmPassword, regTerms, setRegTerms, regSuccess, handleRegisterSubmit } = useNueva();

  return (
            <motion.div
              key="register"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.4 }}
              className="relative overflow-hidden flex-grow flex flex-col items-center justify-center p-5 bg-canvas"
            >
              <AuthBackdrop />
              <main className="relative z-10 w-full max-w-[460px] flex flex-col gap-6">
                <header className="flex flex-col items-center text-center gap-3">
                  <div className="w-16 h-16 bg-brand-500 rounded-xl flex items-center justify-center text-white shadow-lg">
                    <span className="material-symbols-outlined !text-[36px]" style={{ fontVariationSettings: "'FILL' 1" }} aria-hidden="true">
                      warning
                    </span>
                  </div>
                  <h1 className="text-2xl font-extrabold text-brand-ink tracking-tight">
                    MeteoAlerta España
                  </h1>
                  <p className="text-xs text-ink-700 font-semibold max-w-[320px]">
                    Únete a la red de alertas meteorológicas líder para recibir avisos críticos en tiempo real.
                  </p>
                </header>

                <section className="bg-surface glass-panel rounded-xl shadow-sm p-6 border-l-4 border-brand transition-all">
                  {regSuccess ? (
                    <div role="status" aria-live="polite" className="flex flex-col items-center justify-center py-8 text-center">
                      <span className="material-symbols-outlined text-green-500 text-5xl animate-bounce" aria-hidden="true">
                        check_circle
                      </span>
                      <h3 className="text-md font-bold text-ink mt-4">¡Cuenta creada con éxito!</h3>
                      <p className="text-xs text-ink-500 mt-1">Redirigiendo a iniciar sesión...</p>
                    </div>
                  ) : (
                    <form onSubmit={handleRegisterSubmit} className="space-y-4">
                      {/* Name */}
                      <div className="space-y-1">
                        <label className="ui-label" htmlFor="reg-name">
                          Nombre Completo
                        </label>
                        <div className="relative group">
                          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors" aria-hidden="true">
                            person
                          </span>
                          <input
                            id="reg-name"
                            name="name"
                            autoComplete="name"
                            type="text"
                            required
                            placeholder="Ej: Juan Pérez"
                            value={regName}
                            onChange={(e) => setRegName(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm focus:border-brand transition-all"
                          />
                        </div>
                      </div>

                      {/* Email */}
                      <div className="space-y-1">
                        <label className="ui-label" htmlFor="reg-email">
                          Email
                        </label>
                        <div className="relative group">
                          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors" aria-hidden="true">
                            mail
                          </span>
                          <input
                            id="reg-email"
                            name="email"
                            autoComplete="email"
                            type="email"
                            required
                            placeholder="tu@email.com"
                            value={regEmail}
                            onChange={(e) => setRegEmail(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm focus:border-brand transition-all"
                          />
                        </div>
                      </div>

                      {/* Postal Code */}
                      <div className="space-y-1">
                        <label className="ui-label" htmlFor="reg-postal">
                          Código Postal
                        </label>
                        <div className="relative group">
                          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors" aria-hidden="true">
                            pin_drop
                          </span>
                          <input
                            id="reg-postal"
                            name="postalCode"
                            aria-describedby="reg-postal-hint"
                            type="text"
                            inputMode="numeric"
                            autoComplete="postal-code"
                            required
                            maxLength={5}
                            placeholder="Ej: 28001"
                            value={regPostalCode}
                            onChange={(e) => setRegPostalCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                            className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm tracking-widest focus:border-brand transition-all"
                          />
                        </div>
                        <p id="reg-postal-hint" className="text-[11px] text-ink-500 leading-snug">
                          Zona donde quieres recibir los avisos de Protección Civil.
                        </p>
                      </div>

                      {/* Password inputs */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="ui-label" htmlFor="reg-password">
                            Contraseña
                          </label>
                          <div className="relative group">
                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors" aria-hidden="true">
                              lock
                            </span>
                            <input
                              id="reg-password"
                              name="new-password"
                              autoComplete="new-password"
                              type="password"
                              required
                              placeholder="••••••••"
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm focus:border-brand transition-all"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="ui-label" htmlFor="reg-confirm-password">
                            Confirmar
                          </label>
                          <div className="relative group">
                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors" aria-hidden="true">
                              lock_reset
                            </span>
                            <input
                              id="reg-confirm-password"
                              name="confirm-password"
                              autoComplete="new-password"
                              type="password"
                              required
                              placeholder="••••••••"
                              value={regConfirmPassword}
                              onChange={(e) => setRegConfirmPassword(e.target.value)}
                              className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm focus:border-brand transition-all"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Terms */}
                      <div className="flex items-start gap-2 pt-1">
                        <input
                          type="checkbox"
                          id="terms"
                          checked={regTerms}
                          onChange={(e) => setRegTerms(e.target.checked)}
                          className="mt-1 rounded border-line text-brand-ink focus:ring-brand h-4 w-4"
                          required
                        />
                        <label htmlFor="terms" className="text-[11px] text-ink-700 leading-snug">
                          Acepto los{' '}
                          <button type="button" onClick={() => setShowToSModal(true)} className="text-brand-ink hover:underline font-bold bg-transparent border-none p-0 font-inherit text-[11px] cursor-pointer">
                            términos de servicio
                          </button>{' '}
                          y la{' '}
                          <button type="button" onClick={() => setShowPrivacyModal(true)} className="text-brand-ink hover:underline font-bold bg-transparent border-none p-0 font-inherit text-[11px] cursor-pointer">
                            política de privacidad
                          </button>{' '}
                          para recibir avisos de Protección Civil.
                        </label>
                      </div>

                      {/* Error Alert */}
                      {authError && (
                        <div role="alert" className="bg-[var(--danger-tint)] border border-[rgb(var(--sev-red-rgb)/0.25)] p-3 rounded-lg flex items-start gap-2 text-[var(--danger-ink)] text-xs font-semibold">
                          <span className="material-symbols-outlined text-sm flex-shrink-0 mt-0.5" aria-hidden="true">error</span>
                          <p>{authError}</p>
                        </div>
                      )}

                      {/* Submit */}
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-brand text-white font-bold text-sm py-3 rounded-xl shadow-sm hover:bg-brand-500 active:scale-[0.98] transition-all flex items-center justify-center gap-2 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                      >
                        <span>Crear Cuenta</span>
                        <span className="material-symbols-outlined group-hover:translate-x-1 transition-transform" aria-hidden="true">
                          arrow_forward
                        </span>
                      </button>
                    </form>
                  )}
                </section>

                <div className="text-center">
                  <p className="text-xs text-ink-700">
                    ¿Ya tienes una cuenta?{' '}
                    <button type="button"
                      onClick={() => {
                        setAuthState('login');
                        setAuthError(null);
                      }}
                      className="text-brand-ink font-bold hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      Inicia Sesión
                    </button>
                  </p>
                </div>
              </main>
            </motion.div>
  );
};
