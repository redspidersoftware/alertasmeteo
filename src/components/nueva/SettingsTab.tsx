import { useNueva } from './NuevaContext';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { PHENOMENA_OPTIONS } from '../../services/alertFilter';

export const SettingsTab = () => {
  const { user, logout, pushStatus, pushError, pushSubscribe, pushUnsubscribe, installState, installApp, isIOS, darkMode, toggleDarkMode, setShowPrivacyModal, setShowSupportModal, setCurrentTab, prefSeverities, prefPhenomena, postalCodeInput, avatarUrl, saveStatus, handleSeverityToggle, handlePhenomenonToggle, handlePostalCodeUpdate, handleSaveChanges } = useNueva();

  return (
                    <motion.div
                      key="tab-settings"
                      initial={{ opacity: 0, y: 8, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.99, transition: { duration: 0.15 } }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="w-full max-w-7xl mx-auto space-y-6"
                    >
                      <section className="mb-6">
                        <div className="ui-card rounded-xl p-6 flex flex-col md:flex-row items-center gap-4 border-l-4 border-l-brand">
                          <div className="relative">
                            <div className="w-20 h-20 rounded-full bg-[#d7e2ff]/50 border-2 border-[#d7e2ff] shadow-md flex items-center justify-center overflow-hidden">
                              {avatarUrl ? (
                                <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <span className="material-symbols-outlined text-brand-ink text-[40px]" aria-hidden="true">account_circle</span>
                              )}
                            </div>
                          </div>
                          <div className="text-center md:text-left flex-1">
                            <h2 className="text-xl font-bold text-ink">{user?.name || user?.email || 'Tu cuenta'}</h2>
                            <p className="text-base text-ink-700">
                              Alertas Meteo{user?.name && user?.email ? ` • ${user.email}` : ''}
                            </p>
                            <div className="mt-2 flex items-center justify-center md:justify-start gap-2">
                              <label htmlFor="settings-postal-code" className="text-xs font-bold text-ink-700">CP:</label>
                              <input
                                id="settings-postal-code"
                                name="postalCode"
                                type="text"
                                inputMode="numeric"
                                autoComplete="postal-code"
                                maxLength={5}
                                placeholder="28001"
                                value={postalCodeInput}
                                onChange={(e) => handlePostalCodeUpdate(e.target.value)}
                                className="w-24 px-2 py-1 text-sm rounded border border-line bg-surface focus:ring-2 focus:ring-brand focus:border-brand outline-none"
                              />
                            </div>
                          </div>
                        </div>
                      </section>

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                        <div className="lg:col-span-8 space-y-6">

                          {/* Install App Card */}
                          {installState !== 'installed' && (
                            <div className="bg-surface rounded-xl shadow-sm overflow-hidden border border-line/30">
                              <div className="bg-surface-2 px-6 py-4 border-b border-line/30">
                                <h3 className="text-xl font-semibold text-brand-ink flex items-center gap-2">
                                  <span className="material-symbols-outlined" aria-hidden="true">install_mobile</span>
                                  Instalar Aplicación
                                </h3>
                              </div>
                              <div className="p-6 space-y-4">
                                <p className="text-sm text-ink-700">
                                  Instala MeteoAlerta en tu dispositivo para acceder más rápido, recibir notificaciones y usarla sin conexión.
                                </p>

                                {/* Android / Chrome / Edge — un solo clic */}
                                {installState === 'installable' && (
                                  <button type="button"
                                    id="install-app-btn"
                                    onClick={installApp}
                                    className="w-full flex items-center justify-center gap-3 ui-btn-primary active:scale-95 text-white font-bold py-3 px-6 rounded-xl shadow-md transition-all duration-200"
                                  >
                                    <span className="material-symbols-outlined text-[22px]" aria-hidden="true">download</span>
                                    Instalar ahora
                                  </button>
                                )}

                                {/* iOS — instrucciones manuales */}
                                {installState === 'ios' && (
                                  <div className="bg-brand-100/40 border border-brand/20 rounded-xl p-4 space-y-3">
                                    <p className="text-sm font-bold text-brand-ink flex items-center gap-2">
                                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">info</span>
                                      Cómo instalar en iPhone / iPad:
                                    </p>
                                    <ol className="text-sm text-ink-700 space-y-2 list-none">
                                      <li className="flex items-start gap-2">
                                        <span aria-hidden="true" className="bg-brand text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">1</span>
                                        Abre esta página en <strong>Safari</strong>
                                      </li>
                                      <li className="flex items-start gap-2">
                                        <span aria-hidden="true" className="bg-brand text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">2</span>
                                        Pulsa el botón <strong>Compartir</strong> <span className="material-symbols-outlined text-[16px] align-middle" aria-hidden="true">ios_share</span>
                                      </li>
                                      <li className="flex items-start gap-2">
                                        <span aria-hidden="true" className="bg-brand text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">3</span>
                                        Selecciona <strong>"Añadir a pantalla de inicio"</strong>
                                      </li>
                                    </ol>
                                  </div>
                                )}

                                {/* Navegador no compatible */}
                                {installState === 'unsupported' && !isIOS && (
                                  <p className="text-xs text-ink-500 flex items-center gap-1">
                                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">info</span>
                                    Usa Chrome o Edge en Android para instalar la app con un clic.
                                  </p>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Push Notifications Card */}
                          <div className="bg-surface rounded-xl shadow-sm overflow-hidden border border-line/30">
                            <div className="bg-surface-2 px-6 py-4 border-b border-line/30">
                              <h3 className="text-xl font-semibold text-brand-ink flex items-center gap-2">
                                <span className="material-symbols-outlined" aria-hidden="true">notifications</span>
                                Notificaciones Push
                              </h3>
                            </div>
                            <div className="p-6 space-y-3">
                              <p className="text-sm text-ink-700 mb-4">
                                Recibe alertas meteorológicas directamente en tu dispositivo, incluso con la app cerrada.
                                {pushStatus === 'unsupported' && <span className="ml-1 text-[var(--danger)] font-semibold">Tu navegador no soporta notificaciones push.</span>}
                                {pushStatus === 'denied' && <span className="ml-1 text-[var(--danger)] font-semibold">Has bloqueado los permisos. Actívalos en los ajustes del navegador.</span>}
                              </p>
                              {pushError && (
                                <p
                                  role="alert"
                                  className="text-xs font-semibold text-[var(--danger-ink)] bg-[var(--danger-tint)] border border-[rgb(var(--sev-red-rgb)/0.25)] rounded-lg px-3 py-2 flex items-start gap-1.5"
                                >
                                  <span className="material-symbols-outlined text-sm mt-0.5" aria-hidden="true">error</span>
                                  {pushError}
                                </p>
                              )}
                              <div className={`flex items-center justify-between p-4 rounded-lg border ${
                                pushStatus === 'subscribed'
                                  ? 'bg-brand-100/40 border-brand/20'
                                  : 'bg-surface-2/30 border-line/30'
                              }`}>
                                <div className="flex items-center gap-3">
                                  <span aria-hidden="true" className={`w-4 h-4 rounded-full flex-shrink-0 ${
                                    pushStatus === 'subscribed' ? 'bg-brand' : 'bg-ink-500'
                                  }`} />
                                  <div>
                                    <span className={`font-bold block text-sm ${
                                      pushStatus === 'subscribed' ? 'text-brand-ink' : 'text-ink'
                                    }`}>
                                      {pushStatus === 'subscribed' ? 'Notificaciones activas' :
                                       pushStatus === 'loading' ? 'Activando...' :
                                       pushStatus === 'denied' ? 'Bloqueadas por el navegador' :
                                       pushStatus === 'unsupported' ? 'No disponible' :
                                       'Notificaciones desactivadas'}
                                    </span>
                                    <span className={`text-xs italic ${
                                      pushStatus === 'subscribed' ? 'text-brand-ink' : 'text-ink-700'
                                    }`}>
                                      {pushStatus === 'subscribed' ? 'Recibirás alertas aunque la app esté cerrada' : 'Activa para recibir alertas en este dispositivo'}
                                    </span>
                                  </div>
                                </div>
                                {pushStatus !== 'unsupported' && (
                                  <div className="relative inline-block w-12 align-middle select-none transition duration-200 ease-in flex-shrink-0">
                                    <input
                                      id="push-toggle"
                                      type="checkbox"
                                      aria-label="Notificaciones push"
                                      checked={pushStatus === 'subscribed'}
                                      onChange={() => {
                                        if (pushStatus === 'subscribed') {
                                          pushUnsubscribe();
                                        } else {
                                          pushSubscribe();
                                        }
                                      }}
                                      disabled={pushStatus === 'loading' || pushStatus === 'denied'}
                                      className={`absolute block w-6 h-6 rounded-full bg-surface border-4 appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${pushStatus === 'subscribed' ? 'right-0 border-brand' : 'left-0 border-ink-500'}`}
                                    />
                                    <label aria-hidden="true" className={`block overflow-hidden h-6 rounded-full cursor-pointer ${pushStatus === 'subscribed' ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="push-toggle"></label>
                                  </div>
                                )}
                              </div>
                              {pushStatus === 'subscribed' && (
                                <p className="text-[11px] text-ink-500 flex items-center gap-1">
                                  <span className="material-symbols-outlined text-[14px] text-[var(--sev-green-ink)]" aria-hidden="true">check_circle</span>
                                  Este dispositivo está registrado para recibir notificaciones push de MeteoAlerta.
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="bg-surface rounded-xl shadow-sm overflow-hidden border border-line/30">
                            <div className="bg-surface-2 px-6 py-4 border-b border-line/30">
                              <h3 className="text-xl font-semibold text-brand-ink flex items-center gap-2">
                                <span className="material-symbols-outlined" aria-hidden="true">notifications_active</span>
                                Umbrales de Notificación
                              </h3>
                            </div>
                            <div className="p-6 space-y-4">
                              <p className="text-base text-ink-700 mb-4">Selecciona el nivel mínimo de riesgo para recibir alertas en tu dispositivo.</p>
                              <div className="space-y-3">
                                <div className="flex items-center justify-between p-4 bg-[var(--sev-red-tint)] rounded-lg border border-[rgb(var(--sev-red-rgb)/0.25)]">
                                  <div className="flex items-center gap-3">
                                    <span aria-hidden="true" className="w-4 h-4 rounded-full bg-[var(--sev-red)]"></span>
                                    <div>
                                      <span className="font-bold text-[var(--sev-red-ink)] block">Nivel Rojo</span>
                                      <span className="text-xs text-[var(--sev-red-ink)] italic">Riesgo Extremo</span>
                                    </div>
                                  </div>
                                  <div className="relative inline-block w-12 align-middle select-none transition duration-200 ease-in">
                                    <input 
                                      checked={prefSeverities.includes('red')}
                                      onChange={() => handleSeverityToggle('red')}
                                      className={`absolute block w-6 h-6 rounded-full bg-surface border-4 appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${prefSeverities.includes('red') ? 'right-0 border-brand' : 'left-0 border-ink-500'}`} 
                                      aria-label="Nivel Rojo: Riesgo Extremo"
                                      id="toggle-red"
                                      type="checkbox"
                                    />
                                    <label aria-hidden="true" className={`block overflow-hidden h-6 rounded-full cursor-pointer ${prefSeverities.includes('red') ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="toggle-red"></label>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between p-4 bg-[var(--sev-orange-tint)] rounded-lg border border-[rgb(var(--sev-orange-rgb)/0.25)]">
                                  <div className="flex items-center gap-3">
                                    <span aria-hidden="true" className="w-4 h-4 rounded-full bg-[var(--sev-orange)]"></span>
                                    <div>
                                      <span className="font-bold text-[var(--sev-orange-ink)] block">Nivel Naranja</span>
                                      <span className="text-xs text-[var(--sev-orange-ink)] italic">Riesgo Importante</span>
                                    </div>
                                  </div>
                                  <div className="relative inline-block w-12 align-middle select-none transition duration-200 ease-in">
                                    <input 
                                      checked={prefSeverities.includes('orange')}
                                      onChange={() => handleSeverityToggle('orange')}
                                      className={`absolute block w-6 h-6 rounded-full bg-surface border-4 appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${prefSeverities.includes('orange') ? 'right-0 border-brand' : 'left-0 border-ink-500'}`} 
                                      aria-label="Nivel Naranja: Riesgo Importante"
                                      id="toggle-orange"
                                      type="checkbox"
                                    />
                                    <label aria-hidden="true" className={`block overflow-hidden h-6 rounded-full cursor-pointer ${prefSeverities.includes('orange') ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="toggle-orange"></label>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between p-4 bg-[var(--sev-yellow-tint)] rounded-lg border border-[rgb(var(--sev-yellow-rgb)/0.3)]">
                                  <div className="flex items-center gap-3">
                                    <span aria-hidden="true" className="w-4 h-4 rounded-full bg-[var(--sev-yellow)]"></span>
                                    <div>
                                      <span className="font-bold text-[var(--sev-yellow-ink)] block">Nivel Amarillo</span>
                                      <span className="text-xs text-[var(--sev-yellow-ink)] italic">Riesgo Moderado</span>
                                    </div>
                                  </div>
                                  <div className="relative inline-block w-12 align-middle select-none transition duration-200 ease-in">
                                    <input 
                                      checked={prefSeverities.includes('yellow')}
                                      onChange={() => handleSeverityToggle('yellow')}
                                      className={`absolute block w-6 h-6 rounded-full bg-surface border-4 appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${prefSeverities.includes('yellow') ? 'right-0 border-brand' : 'left-0 border-ink-500'}`} 
                                      aria-label="Nivel Amarillo: Riesgo Moderado"
                                      id="toggle-yellow"
                                      type="checkbox"
                                    />
                                    <label aria-hidden="true" className={`block overflow-hidden h-6 rounded-full cursor-pointer ${prefSeverities.includes('yellow') ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="toggle-yellow"></label>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="bg-surface p-6 rounded-xl shadow-sm border border-line/30">
                            <h4 className="font-bold text-brand-ink mb-4 flex items-center gap-2">
                              <span className="material-symbols-outlined" aria-hidden="true">storm</span>
                              Fenómenos Meteorológicos
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                              {PHENOMENA_OPTIONS.map(p => (
                                <label key={p} className="flex items-center justify-between cursor-pointer group bg-surface-2/30 p-3 rounded-lg border border-line/20 hover:border-brand/50 transition-all">
                                  <span className="text-base text-ink capitalize group-hover:text-brand-ink transition-colors">{p}</span>
                                  <input 
                                    type="checkbox" 
                                    checked={prefPhenomena.includes(p)}
                                    onChange={() => handlePhenomenonToggle(p)}
                                    className="rounded border-ink-500 text-brand-ink focus:ring-brand h-5 w-5" 
                                  />
                                </label>
                              ))}
                            </div>
                          </div>
                          <div className="flex justify-end items-center gap-3">
                            {saveStatus && (
                              <p role="status" className={`text-xs font-semibold ${saveStatus.ok ? 'text-[var(--ok-ink)]' : 'text-[var(--danger-ink)]'}`}>
                                {saveStatus.msg}
                              </p>
                            )}
                            <button type="button" onClick={handleSaveChanges} className="bg-brand text-white px-6 py-2 rounded-full font-bold text-xs hover:opacity-90 transition-all active:scale-95 shadow-md flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2">
                              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">save</span>
                              Guardar Cambios
                            </button>
                          </div>
                        </div>

                        <aside className="lg:col-span-4 space-y-6">
                          <div className="bg-surface-2 p-6 rounded-xl shadow-sm space-y-4">
                            <h3 className="text-xl font-semibold text-ink-700 border-b border-line/30 pb-2">Información</h3>
                            <ul className="space-y-4">
                              <li>
                                <button type="button" onClick={() => setCurrentTab('info')} className="w-full flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                  <span className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">online_prediction</span>
                                    <span className="text-base text-ink">Predicción Nacional</span>
                                  </span>
                                  <span className="material-symbols-outlined text-icon group-hover:text-brand-ink" aria-hidden="true">chevron_right</span>
                                </button>
                              </li>
                              <li>
                                <button type="button" onClick={() => setCurrentTab('info')} className="w-full flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                  <span className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">info_i</span>
                                    <span className="text-base text-ink">Qué hacemos</span>
                                  </span>
                                  <span className="material-symbols-outlined text-icon group-hover:text-brand-ink" aria-hidden="true">chevron_right</span>
                                </button>
                              </li>
                              <li className="flex items-center justify-between group">
                                <div className="flex items-center gap-3">
                                  <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">{darkMode ? 'light_mode' : 'dark_mode'}</span>
                                  <span className="text-base text-ink">Modo oscuro</span>
                                </div>
                                <div className="relative inline-block w-12 align-middle select-none transition duration-200 ease-in">
                                  <input
                                    type="checkbox"
                                    checked={darkMode}
                                    onChange={toggleDarkMode}
                                    aria-label="Modo oscuro"
                                    className={`absolute block w-6 h-6 rounded-full bg-surface border-4 appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${darkMode ? 'right-0 border-brand' : 'left-0 border-ink-500'}`}
                                    id="toggle-dark"
                                  />
                                  <label aria-hidden="true" className={`block overflow-hidden h-6 rounded-full cursor-pointer ${darkMode ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="toggle-dark"></label>
                                </div>
                              </li>
                              <li className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                  <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">info</span>
                                  <span className="text-base text-ink">Versión de la App</span>
                                </div>
                                <span className="text-ink-700 font-bold">3.1.0</span>
                              </li>
                              <li>
                                <button type="button" onClick={() => setShowSupportModal(true)} className="w-full flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                  <span className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">contact_support</span>
                                    <span className="text-base text-ink">Contacto y Soporte</span>
                                  </span>
                                  <span className="material-symbols-outlined text-icon group-hover:text-brand-ink" aria-hidden="true">chevron_right</span>
                                </button>
                              </li>
                              <li>
                                <button type="button" onClick={() => setShowPrivacyModal(true)} className="w-full flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                  <span className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">security</span>
                                    <span className="text-base text-ink">Privacidad</span>
                                  </span>
                                  <span className="material-symbols-outlined text-icon group-hover:text-brand-ink" aria-hidden="true">chevron_right</span>
                                </button>
                              </li>
                              <li>
                                <Link
                                  to="/unsubscribe"
                                  className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sev-red)] focus-visible:ring-inset"
                                >
                                  <span className="material-symbols-outlined text-[var(--danger-ink)]" aria-hidden="true">person_remove</span>
                                  <span className="text-base text-[var(--danger-ink)] font-semibold">Darse de baja / Eliminar cuenta</span>
                                  <span className="material-symbols-outlined text-[var(--danger-ink)] ml-auto" aria-hidden="true">chevron_right</span>
                                </Link>
                                <p className="text-[11px] text-ink-500 mt-1 pl-8">Acción irreversible: eliminarás tu cuenta y todos tus datos.</p>
                              </li>
                              <li>
                                <button type="button" onClick={() => setCurrentTab('info')} className="w-full flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                  <span className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">help</span>
                                    <span className="text-base text-ink">Centro de Ayuda</span>
                                  </span>
                                  <span className="material-symbols-outlined text-icon group-hover:text-brand-ink" aria-hidden="true">chevron_right</span>
                                </button>
                              </li>
                            </ul>
                          </div>
                          <div className="bg-brand text-white p-6 rounded-xl shadow-lg relative overflow-hidden">
                            <div className="relative z-10">
                              <h4 className="font-bold text-lg mb-2 text-white">Canal Oficial</h4>
                              <p className="text-sm text-white leading-relaxed">
                                MeteoAlerta utiliza datos en tiempo real de AEMET y Protección Civil. En caso de emergencia, siga siempre las instrucciones de las autoridades locales.
                              </p>
                            </div>
                            <div aria-hidden="true" className="absolute top-0 right-0 -mr-8 -mt-8 w-32 h-32 bg-brand-500/20 rounded-full blur-2xl"></div>
                            <div aria-hidden="true" className="absolute bottom-0 left-0 -ml-4 -mb-4 w-24 h-24 bg-[#acc7ff]/10 rounded-full blur-xl"></div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              if (confirm('¿Desea cerrar sesión?')) {
                                await logout();
                              }
                            }}
                            className="w-full py-4 rounded-xl bg-[var(--danger-tint)] text-[var(--danger-ink)] font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">logout</span>
                            Cerrar Sesión
                          </button>
                        </aside>
                      </div>
                    </motion.div>
  );
};
