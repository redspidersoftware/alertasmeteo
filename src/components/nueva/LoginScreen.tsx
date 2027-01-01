import { useNueva } from './NuevaContext';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AuthBackdrop } from '../AuthBackdrop';

export const LoginScreen = () => {
  const { setShowToSModal, setShowPrivacyModal, setShowSupportModal, setAuthState, email, setEmail, password, setPassword, showPassword, setShowPassword, authError, setAuthError, loading, showForgot, setShowForgot, forgotEmail, setForgotEmail, forgotState, setForgotState, forgotError, setForgotError, handleGoogleLogin, handleLoginSubmit, handleForgotSubmit } = useNueva();

  return (
            <motion.div
              key="login"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.4 }}
              className="relative overflow-hidden flex-grow flex flex-col items-center justify-center p-5 bg-canvas"
            >
              <AuthBackdrop />
              <main className="relative z-10 w-full max-w-[440px] flex flex-col gap-6">
                {/* Header / Brand Section */}
                <header className="flex flex-col items-center text-center gap-4">
                  <div className="w-20 h-20 rounded-xl bg-surface-2 flex items-center justify-center p-1 overflow-hidden shadow-sm">
                    <img
                      alt="MeteoAlerta España Logo"
                      width={1024}
                      height={1024}
                      className="w-full h-full object-contain"
                      src="/logo.webp"
                    />
                  </div>
                  <div className="space-y-1">
                    <h1 className="text-2xl md:text-3xl font-extrabold text-brand-ink tracking-tight">
                      MeteoAlerta España
                    </h1>
                    <p className="text-sm text-ink-700 max-w-[320px] mx-auto font-medium">
                      Accede a la red oficial de alertas meteorológicas y protección civil en tiempo real.
                    </p>
                  </div>
                </header>

                {/* Login Card */}
                <section className="bg-surface login-card rounded-xl p-6 flex flex-col gap-6">
                  <form onSubmit={handleLoginSubmit} className="flex flex-col gap-4">
                    {/* Email Input */}
                    <div className="flex flex-col gap-1">
                      <label className="text-xs font-semibold text-ink ml-1" htmlFor="email">
                        Correo electrónico
                      </label>
                      <div className="relative group">
                        <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors" aria-hidden="true">
                          mail
                        </span>
                        <input
                          className="w-full pl-11 pr-4 py-3 bg-canvas border border-line rounded-lg text-sm text-ink focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                          id="email"
                          type="email"
                          autoComplete="email"
                          placeholder="ejemplo@correo.es"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    {/* Password Input */}
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between items-center ml-1">
                        <label className="text-xs font-semibold text-ink" htmlFor="password">
                          Contraseña
                        </label>
                        <button
                          type="button"
                          aria-expanded={showForgot}
                          aria-controls="forgot-password-panel"
                          onClick={() => {
                            setShowForgot((v) => !v);
                            setAuthError(null);
                            setForgotState('idle');
                            setForgotError(null);
                            if (!forgotEmail && email) setForgotEmail(email);
                          }}
                          className="text-xs text-brand-ink hover:underline font-semibold transition-all bg-transparent border-none p-0 font-inherit cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        >
                          ¿Olvidaste tu contraseña?
                        </button>
                      </div>
                      <div className="relative group">
                        <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors" aria-hidden="true">
                          lock
                        </span>
                        <input
                          className="w-full pl-11 pr-11 py-3 bg-canvas border border-line rounded-lg text-sm text-ink focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                          id="password"
                          autoComplete="current-password"
                          type={showPassword ? 'text' : 'password'}
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                        <button
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-2.5 rounded-lg text-ink-500 hover:text-ink-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                          type="button"
                          aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                          aria-pressed={showPassword}
                          aria-controls="password"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            {showPassword ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Forgot password panel */}
                    {showForgot && (
                      forgotState === 'sent' ? (
                        <div id="forgot-password-panel" role="status" className="bg-surface-2 border border-line p-3 rounded-lg flex items-start gap-2 text-ink-700 text-xs font-semibold">
                          <span className="material-symbols-outlined text-sm flex-shrink-0 mt-0.5" aria-hidden="true">mark_email_read</span>
                          <p>
                            Si el correo existe, recibirás un enlace para restablecer tu contraseña. Revisa también la carpeta de spam.
                          </p>
                        </div>
                      ) : (
                        <form id="forgot-password-panel" onSubmit={handleForgotSubmit} className="flex flex-col gap-2 bg-surface-2 border border-line p-3 rounded-lg">
                          <label className="text-xs font-semibold text-ink" htmlFor="forgot-email">
                            Te enviaremos un enlace de recuperación a tu correo
                          </label>
                          <input
                            className="w-full px-3 py-2.5 bg-canvas border border-line rounded-lg text-sm text-ink focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                            id="forgot-email"
                            type="email"
                            autoComplete="email"
                            placeholder="ejemplo@correo.es"
                            value={forgotEmail}
                            onChange={(e) => setForgotEmail(e.target.value)}
                            required
                          />
                          {forgotError && (
                            <p role="alert" className="text-[var(--danger-ink)] text-xs font-semibold">{forgotError}</p>
                          )}
                          <div className="flex gap-2">
                            <button
                              type="submit"
                              disabled={forgotState === 'sending'}
                              aria-busy={forgotState === 'sending'}
                              className="flex-1 py-2.5 bg-brand text-white text-xs font-bold rounded-lg hover:bg-brand-500 transition-all active:scale-[0.98] disabled:opacity-60 flex justify-center items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                            >
                              {forgotState === 'sending' ? (
                                <>
                                  <span aria-hidden="true" className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                  <span className="sr-only">Enviando enlace…</span>
                                </>
                              ) : (
                                'Enviar enlace'
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => { setShowForgot(false); setForgotState('idle'); setForgotError(null); }}
                              className="py-2.5 px-3 rounded-lg text-xs font-bold text-ink-500 hover:text-ink-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              Cancelar
                            </button>
                          </div>
                        </form>
                      )
                    )}

                    {/* Error Alert */}
                    {authError && (
                      <div role="alert" className="bg-[var(--danger-tint)] border border-[rgb(var(--sev-red-rgb)/0.25)] p-3 rounded-lg flex items-start gap-2 text-[var(--danger-ink)] text-xs font-semibold">
                        <span className="material-symbols-outlined text-sm flex-shrink-0 mt-0.5" aria-hidden="true">error</span>
                        <p>{authError}</p>
                      </div>
                    )}

                    {/* Submit Button */}
                    <button
                      className="w-full mt-2 py-3 bg-brand text-white font-bold text-sm rounded-lg shadow-sm hover:bg-brand-500 transition-all active:scale-[0.98] flex justify-center items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                      type="submit"
                      disabled={loading}
                      aria-busy={loading}
                    >
                      {loading ? (
                        <>
                          <span aria-hidden="true" className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span className="sr-only">Iniciando sesión…</span>
                        </>
                      ) : (
                        <>
                          <span>Iniciar Sesión</span>
                          <span className="material-symbols-outlined" aria-hidden="true">login</span>
                        </>
                      )}
                    </button>
                  </form>

                  {/* Divider */}
                  <div className="flex items-center gap-4">
                    <div className="flex-1 h-[1px] bg-ink-300/50"></div>
                    <span className="text-[11px] font-bold text-ink-500 uppercase tracking-widest">
                      o continuar con
                    </span>
                    <div className="flex-1 h-[1px] bg-ink-300/50"></div>
                  </div>

                  {/* Google Sign In */}
                  <button 
                    onClick={handleGoogleLogin} 
                    disabled={loading}
                    type="button"
                    className="w-full py-3 bg-canvas border border-line rounded-lg text-sm text-ink font-semibold flex items-center justify-center gap-3 hover:bg-surface-2 transition-all active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                  >
                    <svg height="18" viewBox="0 0 24 24" width="18" aria-hidden="true" focusable="false">
                      <path
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        fill="#4285F4"
                      ></path>
                      <path
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        fill="#34A853"
                      ></path>
                      <path
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        fill="#FBBC05"
                      ></path>
                      <path
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        fill="#EA4335"
                      ></path>
                    </svg>
                    <span>Google</span>
                  </button>

                  <p className="text-center text-sm text-ink-700">
                    ¿No tienes una cuenta?{' '}
                    <button type="button"
                      onClick={() => {
                        setAuthState('register');
                        setAuthError(null);
                      }}
                      className="text-brand-ink font-bold hover:underline rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      Crear una cuenta nueva
                    </button>
                  </p>
                </section>

                {/* Footer Links */}
                <footer className="mt-4 flex flex-col items-center gap-2">
                  <div className="flex gap-4 flex-wrap justify-center text-xs">
                    <button type="button" onClick={() => setShowToSModal(true)} className="text-ink-500 hover:text-ink-700 transition-colors cursor-pointer bg-transparent border-none p-0 font-inherit text-xs rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                      Términos de servicio
                    </button>
                    <button type="button" onClick={() => setShowPrivacyModal(true)} className="text-ink-500 hover:text-ink-700 transition-colors cursor-pointer bg-transparent border-none p-0 font-inherit text-xs rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                      Política de privacidad
                    </button>
                    <button type="button" onClick={() => setShowSupportModal(true)} className="text-ink-500 hover:text-ink-700 transition-colors cursor-pointer bg-transparent border-none p-0 font-inherit text-xs rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                      Soporte técnico
                    </button>
                    <Link to="/eula" className="text-ink-500 hover:text-ink-700 transition-colors text-xs rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                      EULA
                    </Link>
                  </div>
                  <p className="text-xs text-ink-500 font-medium">
                    © 2026 MeteoAlerta España. Todos los derechos reservados.
                  </p>
                </footer>
              </main>
            </motion.div>
  );
};
