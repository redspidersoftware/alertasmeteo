import { useNueva } from './NuevaContext';
import { motion } from 'framer-motion';
import { IDLE_SUPPORT } from './shared';
import { SupportFeedback } from './SupportFeedback';

export const InfoTab = () => {
  const { infoSupport, setInfoSupport, sendSupportForm, setCurrentTab, setSelectedAlert, prediction, predictionError, loadPrediction, filteredAlerts } = useNueva();

  return (
                    <motion.div
                      key="tab-info"
                      initial={{ opacity: 0, y: 8, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.99, transition: { duration: 0.15 } }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-8 max-w-6xl mx-auto"
                    >
                      {/* La cabecera global (AppHeader) ya titula la sección */}

                      {/* Section 1: Predicción Nacional (Bento Layout) */}
                      <section className="space-y-4">
                        <div className="flex items-center gap-2">
                          <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">distance</span>
                          <h3 className="font-bold text-base text-ink">Predicción Nacional</h3>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                          {/* Main Prediction Details */}
                          <div className="md:col-span-2 bg-surface rounded-2xl p-6 border-l-4 border-brand shadow-sm relative overflow-hidden flex flex-col justify-between min-h-[250px]">
                            {prediction ? (
                              <div className="relative z-10 space-y-4">
                                <div className="flex justify-between items-start">
                                  <div>
                                    <p className="text-[11px] font-bold text-ink-500 uppercase tracking-wider">Hoy en la Península</p>
                                    <p className="text-lg font-extrabold text-brand-ink mt-1">
                                      {prediction.significantPhenomena ? prediction.significantPhenomena.split('.')[0] : 'Estabilidad General'}
                                    </p>
                                  </div>
                                  <span className="material-symbols-outlined text-brand-ink text-4xl" style={{ fontVariationSettings: "'FILL' 1" }} aria-hidden="true">cloud_sync</span>
                                </div>
                                <p className="text-xs text-ink-700 leading-relaxed max-w-xl line-clamp-3">
                                  {prediction.generalPrediction || 'Cielos mayormente despejados con algunos intervalos de nubosidad en el tercio norte peninsular.'}
                                </p>
                                <div className="flex flex-wrap gap-2 pt-2">
                                  <span className="flex items-center gap-1 text-[11px] font-bold bg-[#d7e2ff] text-[#001a40] px-3 py-1 rounded-full">
                                    <span className="material-symbols-outlined text-xs" aria-hidden="true">device_thermostat</span> Termómetro Estable
                                  </span>
                                  <span className="flex items-center gap-1 text-[11px] font-bold bg-surface-2 text-ink-700 px-3 py-1 rounded-full">
                                    <span className="material-symbols-outlined text-xs" aria-hidden="true">air</span> Viento Moderado
                                  </span>
                                </div>
                              </div>
                            ) : predictionError ? (
                              <div role="status" aria-live="polite" className="flex flex-col items-center justify-center h-full text-ink-500 gap-2">
                                <span className="material-symbols-outlined text-3xl text-[var(--danger-ink)]" aria-hidden="true">cloud_off</span>
                                <p className="text-xs font-semibold text-center">No se pudo cargar la predicción de AEMET.</p>
                                <button
                                  type="button"
                                  onClick={() => void loadPrediction()}
                                  className="text-xs font-bold text-brand-ink hover:underline flex items-center gap-1 bg-transparent border-none p-0 font-inherit cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded"
                                >
                                  <span className="material-symbols-outlined text-sm" aria-hidden="true">refresh</span>
                                  Reintentar
                                </button>
                              </div>
                            ) : (
                              <div role="status" aria-live="polite" className="flex flex-col items-center justify-center h-full text-ink-500">
                                <div aria-hidden="true" className="w-6 h-6 border-2 border-brand/30 border-t-brand rounded-full animate-spin mb-2" />
                                <p className="text-xs font-semibold">Cargando datos oficiales AEMET...</p>
                              </div>
                            )}
                            <div className="absolute right-[-10%] bottom-[-10%] opacity-5 pointer-events-none">
                              <span className="material-symbols-outlined text-[200px]" aria-hidden="true">map</span>
                            </div>
                          </div>

                          {/* Active Warnings Metric */}
                          <div className="bg-surface rounded-2xl p-6 border-l-4 border-[var(--sev-orange)] shadow-sm flex flex-col justify-between">
                            <div>
                              <span className="text-[11px] font-bold text-ink-500 uppercase tracking-wider block">Avisos Activos</span>
                              <h4 className="text-2xl font-extrabold text-ink mt-2">
                                {filteredAlerts.length} {filteredAlerts.length === 1 ? 'Aviso' : 'Avisos'}
                              </h4>
                              <p className="text-xs text-ink-700 mt-2 leading-relaxed">
                                {filteredAlerts.length > 0 
                                  ? 'Existen alertas de riesgo meteorológico vigentes según las últimas actualizaciones de AEMET.' 
                                  : 'No hay alertas activas en el territorio nacional con los filtros actuales.'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (filteredAlerts.length === 1) {
                                  setSelectedAlert(filteredAlerts[0] ?? null);
                                } else {
                                  setSelectedAlert(null);
                                }
                                setCurrentTab('alertas');
                              }}
                              disabled={filteredAlerts.length === 0}
                              className="mt-6 w-full ui-btn-primary text-white font-bold text-xs py-3 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
                            >
                              <span>
                                {filteredAlerts.length > 1
                                  ? `Ver los ${filteredAlerts.length} avisos`
                                  : filteredAlerts.length === 1
                                    ? 'Ver Detalles'
                                    : 'Sin avisos activos'}
                              </span>
                              <span className="material-symbols-outlined text-xs" aria-hidden="true">arrow_forward</span>
                            </button>
                          </div>
                        </div>
                      </section>

                      {/* Section 2: Qué hacemos (High-End Card) */}
                      <section className="bg-surface rounded-2xl border border-line/30 overflow-hidden shadow-sm">
                        <div className="grid grid-cols-1 md:grid-cols-2">
                          <div className="relative min-h-[220px] md:h-auto">
                            <img
                              alt="Centro Meteorológico"
                              width={1024}
                              height={1024}
                              loading="lazy"
                              decoding="async"
                              className="absolute inset-0 w-full h-full object-cover"
                              src="/weather_center.webp"
                            />
                            <div className="absolute inset-0 bg-brand/20 backdrop-grayscale-[0.4]"></div>
                          </div>
                          <div className="p-6 md:p-8 flex flex-col justify-center">
                            <div className="flex items-center gap-2 mb-3">
                              <span className="material-symbols-outlined text-brand-ink" style={{ fontVariationSettings: "'FILL' 1" }} aria-hidden="true">verified_user</span>
                              <h3 className="font-bold text-base text-ink">Qué hacemos</h3>
                            </div>
                            <p className="text-sm font-semibold text-ink mb-3 leading-snug">
                              Garantizando la seguridad ciudadana a través de la precisión meteorológica.
                            </p>
                            <p className="text-xs text-ink-700 leading-relaxed mb-4">
                              MeteoAlerta es una plataforma independiente de visualización de riesgos meteorológicos en tiempo real. Integramos datos directos de la <strong>AEMET</strong> y avisos oficiales de <strong>Protección Civil</strong>.
                            </p>
                            <ul className="space-y-2 text-xs text-ink-700 font-semibold">
                              <li className="flex items-start gap-2">
                                <span className="material-symbols-outlined text-green-600 text-sm mt-0.5" aria-hidden="true">check_circle</span>
                                <span>Actualización continua cada 10 minutos.</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <span className="material-symbols-outlined text-green-600 text-sm mt-0.5" aria-hidden="true">check_circle</span>
                                <span>Avisos de riesgo clasificados según AEMET.</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <span className="material-symbols-outlined text-green-600 text-sm mt-0.5" aria-hidden="true">check_circle</span>
                                <span>Alertas adaptadas con instrucciones de seguridad.</span>
                              </li>
                            </ul>
                          </div>
                        </div>
                      </section>

                      {/* Section 3: Contacto (Form + Social Channels) */}
                      <section className="grid grid-cols-1 md:grid-cols-5 gap-8">
                        {/* Contact Form */}
                        <div className="md:col-span-3 space-y-4">
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">mail</span>
                            <h3 className="font-bold text-base text-ink">Formulario de Soporte</h3>
                          </div>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const form = e.currentTarget;
                              void sendSupportForm(form, setInfoSupport);
                            }}
                            onChangeCapture={() => setInfoSupport(s => (s.ok || s.error ? IDLE_SUPPORT : s))}
                            className="bg-surface p-6 rounded-2xl border border-line/30 space-y-4 shadow-sm"
                          >
                            <div className="space-y-1">
                              <label className="ui-label ml-1" htmlFor="email-contacto">
                                Tu email
                              </label>
                              <input
                                className="w-full bg-canvas border border-line rounded-lg px-4 py-2.5 text-xs text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand transition-all"
                                id="email-contacto"
                                name="email"
                                placeholder="ejemplo@correo.es"
                                type="email"
                                autoComplete="email"
                                required
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="ui-label ml-1" htmlFor="asunto">
                                Asunto
                              </label>
                              <input
                                className="w-full bg-canvas border border-line rounded-lg px-4 py-2.5 text-xs text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand transition-all"
                                id="asunto"
                                name="subject"
                                placeholder="Ej: Error en el mapa / Sugerencia"
                                type="text"
                                required
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="ui-label ml-1" htmlFor="mensaje">
                                Mensaje
                              </label>
                              <textarea
                                className="w-full bg-canvas border border-line rounded-lg px-4 py-2.5 text-xs text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand transition-all"
                                id="mensaje"
                                name="message"
                                placeholder="Escribe tu consulta o reporte aquí..."
                                rows={4}
                                required
                              />
                            </div>
                            <SupportFeedback state={infoSupport} />
                            <button
                              className="w-full ui-btn-primary text-white font-bold text-xs py-3 rounded-xl shadow-sm transition-all active:scale-[0.98] disabled:opacity-60 disabled:pointer-events-none"
                              type="submit"
                              disabled={infoSupport.sending}
                              aria-busy={infoSupport.sending}
                            >
                              {infoSupport.sending ? 'Enviando...' : 'Enviar Mensaje'}
                            </button>
                          </form>
                        </div>

                        {/* Social Channels */}
                        <div className="md:col-span-2 space-y-4">
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">share</span>
                            <h3 className="font-bold text-base text-ink">Canales Oficiales</h3>
                          </div>
                          <div className="space-y-3">
                            <a
                              href="https://twitter.com/AlertasMeteoES"
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center justify-between p-4 bg-surface border border-line/30 rounded-2xl hover:bg-canvas transition-all shadow-sm group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-[#1DA1F2]/10 flex items-center justify-center text-[#1DA1F2]">
                                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                                  </svg>
                                </div>
                                <div>
                                  <p className="font-bold text-xs text-ink">X (Twitter)</p>
                                  <p className="text-[11px] text-ink-500 font-semibold">@AlertasMeteoES</p>
                                </div>
                              </div>
                              <span className="material-symbols-outlined text-ink-500 text-sm group-hover:text-brand-ink" aria-hidden="true">open_in_new</span>
                            </a>
                            
                            <a
                              href="https://t.me/alertasMeteoBot"
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center justify-between p-4 bg-surface border border-line/30 rounded-2xl hover:bg-canvas transition-all shadow-sm group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-[#0088cc]/10 flex items-center justify-center text-[#0088cc] dark:text-sky-300">
                                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.27-.02-.12.02-1.96 1.25-5.54 3.69-.52.36-1 .53-1.42.52-.47-.01-1.37-.26-2.03-.48-.82-.27-1.47-.42-1.42-.88.03-.24.35-.49.97-.75 3.81-1.65 6.35-2.75 7.61-3.3 3.61-1.56 4.36-1.83 4.85-1.84.11 0 .35.03.5.16.13.12.17.28.18.39.01.07.01.14 0 .2z" />
                                  </svg>
                                </div>
                                <div>
                                  <p className="font-bold text-xs text-ink">Telegram</p>
                                  <p className="text-[11px] text-ink-500 font-semibold">@alertasMeteoBot</p>
                                </div>
                              </div>
                              <span className="material-symbols-outlined text-ink-500 text-sm group-hover:text-brand-ink" aria-hidden="true">open_in_new</span>
                            </a>
                          </div>
                        </div>
                      </section>
                    </motion.div>
  );
};
