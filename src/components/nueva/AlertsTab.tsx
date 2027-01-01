import { useNueva } from './NuevaContext';
import { severityName } from '../../theme/severity';
import { fmtDT, formatClockTime } from '../../utils/date';

// Valores pseudoaleatorios deterministas: mismas partículas en cada render (puro para React).
const rnd = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
import { motion } from 'framer-motion';
import { Countdown, VigenciaBar, NuevaBadge } from '../AlertDynamics';
import { VirtualList } from '../VirtualList';

const alertKey = (alert: { id: string }) => alert.id;
const alertRowSize = () => 56;

export const AlertsTab = () => {
  const { setCurrentTab, selectedAlert, setSelectedAlert, userZoneAlerts, copiedLinkId, visibleAlerts, detailTiming, shareAlert, shareAlertWhatsApp, shareAlertTelegram, copyAlertLink } = useNueva();

  return (
                    <motion.div
                      key="tab-alertas"
                      initial={{ opacity: 0, y: 8, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.99, transition: { duration: 0.15 } }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-6 max-w-4xl mx-auto"
                    >
                      <div className="flex justify-between items-center mb-4">
                        <button type="button"
                          onClick={() => setCurrentTab('map')}
                          className="flex items-center gap-1.5 text-brand-ink font-bold text-xs hover:underline transition-all bg-surface px-3 py-1.5 rounded-lg border border-line/30 shadow-sm"
                        >
                          <span className="material-symbols-outlined text-sm" aria-hidden="true">arrow_back</span>
                          <span>Volver al Mapa</span>
                        </button>
                      </div>

                      {selectedAlert ? (
                        <div className="space-y-6">
                          {/* Hero Alert Card */}
                          <motion.section
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.35 }}
                            className={`relative bg-surface rounded-2xl border-2 border-l-[10px] shadow-sm overflow-hidden transition-colors ${selectedAlert.severity === 'orange' || selectedAlert.severity === 'red' ? 'urgent-pulse' : ''}`}
                            style={{
                              borderColor: `var(--sev-${selectedAlert.severity === 'red' || selectedAlert.severity === 'orange' ? selectedAlert.severity : 'yellow'})`
                            }}
                          >
                            {/* Effects Container */}
                            <div aria-hidden="true" className={`pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-2xl ${selectedAlert.event?.toLowerCase().includes('tormenta') ? 'lightning-flash' : ''}`}>
                              {/* Rain Effect */}
                              {(selectedAlert.event?.toLowerCase().includes('lluvia') || selectedAlert.event?.toLowerCase().includes('tormenta')) && (
                                Array.from({ length: 30 }).map((_, i) => (
                                  <div key={`rain-${i}`} className="raindrop" style={{
                                    left: `${rnd(i, 1) * 100}%`,
                                    animationDuration: `${0.4 + rnd(i, 2) * 0.5}s`,
                                    animationDelay: `${rnd(i, 3) * 2}s`,
                                    opacity: 0.2 + rnd(i, 4) * 0.4
                                  }} />
                                ))
                              )}
                              {/* Snow Effect */}
                              {(selectedAlert.event?.toLowerCase().includes('nieve') || selectedAlert.event?.toLowerCase().includes('nevad')) && (
                                Array.from({ length: 40 }).map((_, i) => (
                                  <div key={`snow-${i}`} className="snowdrop" style={{
                                    left: `${rnd(i, 5) * 100}%`,
                                    animationDuration: `${2 + rnd(i, 6) * 3}s`,
                                    animationDelay: `${rnd(i, 7) * 5}s`,
                                    width: `${3 + rnd(i, 8) * 3}px`,
                                    height: `${3 + rnd(i, 9) * 3}px`,
                                    opacity: 0.4 + rnd(i, 10) * 0.6
                                  }} />
                                ))
                              )}
                              {/* Wind Effect */}
                              {(selectedAlert.event?.toLowerCase().includes('viento') || selectedAlert.event?.toLowerCase().includes('costero') || selectedAlert.event?.toLowerCase().includes('galerna')) && (
                                Array.from({ length: 15 }).map((_, i) => (
                                  <div key={`wind-${i}`} className="windline" style={{
                                    top: `${rnd(i, 11) * 100}%`,
                                    animationDuration: `${0.5 + rnd(i, 12) * 1.5}s`,
                                    animationDelay: `${rnd(i, 13) * 3}s`,
                                    width: `${40 + rnd(i, 14) * 80}px`,
                                    opacity: 0.3 + rnd(i, 15) * 0.5
                                  }} />
                                ))
                              )}
                            </div>
                            
                            <div className="relative z-10 px-5 py-3 flex flex-wrap justify-between items-center gap-2 border-b border-line/10 bg-surface-3/70">
                              <div className="flex items-center gap-2">
                                <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full animate-ping"
                                  style={{
                                    backgroundColor: `var(--sev-${selectedAlert.severity === 'red' || selectedAlert.severity === 'orange' ? selectedAlert.severity : 'yellow'})`
                                  }}
                                />
                                <span className="text-[11px] font-bold uppercase tracking-widest"
                                  style={{
                                    color: selectedAlert.severity === 'red'
                                      ? 'var(--sev-red-ink)'
                                      : selectedAlert.severity === 'orange'
                                        ? 'var(--sev-orange-ink)'
                                        : 'var(--sev-yellow-deep)'
                                  }}
                                >
                                  Aviso Nivel {severityName(selectedAlert.severity)}
                                </span>
                                {detailTiming?.isNew && <NuevaBadge />}
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1.5 bg-surface px-3 py-1 rounded-lg border border-line/20 text-[11px] font-semibold text-ink-700">
                                  <span className="material-symbols-outlined text-xs" aria-hidden="true">schedule</span>
                                  <span className="hidden sm:inline tabular-nums">Expira: {fmtDT(selectedAlert.expires)}</span>
                                  <span className="sm:hidden tabular-nums">{formatClockTime(selectedAlert.expires)}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => shareAlert(selectedAlert)}
                                  className="flex items-center gap-1 bg-brand text-white px-3 py-1 rounded-lg text-[11px] font-bold hover:bg-brand-500 transition-all"
                                  title="Compartir alerta"
                                  aria-label="Compartir alerta"
                                >
                                  <span className="material-symbols-outlined text-xs" aria-hidden="true">share</span>
                                  <span className="hidden sm:inline">Compartir</span>
                                </button>
                              </div>
                            </div>
                            <div className="relative z-10 p-6 space-y-4">
                              <div>
                                <h2 className="text-xl font-extrabold text-ink leading-tight">{selectedAlert.event}</h2>
                                <div className="flex items-center gap-1.5 text-brand-ink font-bold mt-1.5">
                                  <span className="material-symbols-outlined text-xs" aria-hidden="true">location_on</span>
                                  <span className="text-xs uppercase">{selectedAlert.area}</span>
                                </div>
                              </div>
                              {/* B1 + B2 — Cuenta atrás y vigencia consumida */}
                              {detailTiming && (
                                <motion.div
                                  initial={{ opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.3, delay: 0.12 }}
                                  className="flex items-center gap-3 bg-canvas/80 border border-line/30 p-3 rounded-xl"
                                >
                                  <span className={`material-symbols-outlined text-lg ${detailTiming.urgent ? 'text-[var(--danger)]' : 'text-brand-ink'}`} aria-hidden="true">
                                    hourglass_bottom
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-baseline justify-between gap-2">
                                      <p className="text-[11px] font-bold uppercase tracking-wider">
                                        <Countdown timing={detailTiming} />
                                      </p>
                                      {detailTiming.isNew && <NuevaBadge />}
                                    </div>
                                    <VigenciaBar progress={detailTiming.progress} className="mt-1.5" />
                                  </div>
                                </motion.div>
                              )}
                              <div className="grid grid-cols-2 gap-4">
                                <div className="bg-canvas/80 backdrop-blur-[2px] p-4 rounded-xl border border-line/30">
                                  <p className="text-[11px] font-bold uppercase text-ink-500 tracking-wider mb-1">Severidad</p>
                                  <p className="text-lg font-extrabold text-brand-ink capitalize">
                                    {severityName(selectedAlert.severity)}
                                  </p>
                                </div>
                                <div className="bg-canvas/80 backdrop-blur-[2px] p-4 rounded-xl border border-line/30">
                                  <p className="text-[11px] font-bold uppercase text-ink-500 tracking-wider mb-1">Fenómeno</p>
                                  <p className="text-lg font-extrabold text-brand-ink capitalize">{selectedAlert.event || 'Meteorológico'}</p>
                                </div>
                              </div>
                              {/* Share buttons row */}
                              <div className="flex flex-wrap gap-2 pt-1">
                                <button type="button"
                                  onClick={() => shareAlert(selectedAlert)}
                                  className="flex items-center gap-1.5 bg-canvas border border-line/40 px-3 py-2 rounded-lg text-xs font-bold text-ink-700 hover:bg-surface-2 hover:border-brand/40 transition-all"
                                >
                                  <span className="material-symbols-outlined text-sm text-brand-ink" aria-hidden="true">ios_share</span>
                                  Compartir
                                </button>
                                <button type="button"
                                  onClick={() => shareAlertWhatsApp(selectedAlert)}
                                  className="flex items-center gap-1.5 bg-[#25d366]/10 border border-[#25d366]/30 px-3 py-2 rounded-lg text-xs font-bold text-[#0f6b5c] dark:text-green-400 hover:bg-[#25d366]/20 transition-all"
                                >
                                  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                                  </svg>
                                  WhatsApp
                                </button>
                                <button type="button"
                                  onClick={() => shareAlertTelegram(selectedAlert)}
                                  className="flex items-center gap-1.5 bg-[#0088cc]/10 border border-[#0088cc]/30 px-3 py-2 rounded-lg text-xs font-bold text-[#00668f] dark:text-sky-300 hover:bg-[#0088cc]/20 transition-all"
                                >
                                  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.27-.02-.12.02-1.96 1.25-5.54 3.69-.52.36-1 .53-1.42.52-.47-.01-1.37-.26-2.03-.48-.82-.27-1.47-.42-1.42-.88.03-.24.35-.49.97-.75 3.81-1.65 6.35-2.75 7.61-3.3 3.61-1.56 4.36-1.83 4.85-1.84.11 0 .35.03.5.16.13.12.17.28.18.39.01.07.01.14 0 .2z"/>
                                  </svg>
                                  Telegram
                                </button>
                                <button type="button"
                                  onClick={() => copyAlertLink(selectedAlert)}
                                  className="flex items-center gap-1.5 bg-canvas border border-line/40 px-3 py-2 rounded-lg text-xs font-bold text-ink-700 hover:bg-surface-2 hover:border-brand/40 transition-all"
                                >
                                  <span className="material-symbols-outlined text-sm text-brand-ink" aria-hidden="true">
                                    {copiedLinkId === selectedAlert.id ? 'check' : 'link'}
                                  </span>
                                  {copiedLinkId === selectedAlert.id ? '¡Copiado!' : 'Copiar enlace'}
                                </button>
                              </div>
                            </div>
                          </motion.section>

                          {/* Technical Description */}
                          <motion.section
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.35, delay: 0.08 }}
                            className="bg-surface p-6 rounded-2xl border border-line/30 shadow-sm space-y-3">
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-brand-ink" aria-hidden="true">monitoring</span>
                              <h3 className="font-bold text-sm text-ink">Detalle Técnico</h3>
                            </div>
                            <p className="text-xs text-ink-700 leading-relaxed whitespace-pre-line">
                              {selectedAlert.description || 'No hay descripción detallada disponible en el boletín técnico para esta alerta.'}
                            </p>
                          </motion.section>

                          {/* Safety Instructions */}
                          <motion.section
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.35, delay: 0.16 }}
                            className="bg-brand text-white p-6 rounded-2xl shadow-sm space-y-4">
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-[#acc7ff]" aria-hidden="true">safety_check</span>
                              <h3 className="font-bold text-sm">Instrucciones de Seguridad</h3>
                            </div>
                            <div className="bg-white/10 p-4 rounded-xl backdrop-blur-sm border border-white/10 text-xs leading-relaxed">
                              {selectedAlert.instruction || 'Manténgase informado y siga las indicaciones de los servicios de Protección Civil y emergencias en su localidad.'}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <span className="bg-white/20 px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider">Evite zonas inundables</span>
                              <span className="bg-white/20 px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider">Cierre puertas y ventanas</span>
                            </div>
                          </motion.section>

                          {/* Emergency Contacts */}
                          <motion.section
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.35, delay: 0.24 }}
                            className="bg-surface-3/50 p-6 rounded-2xl border border-line/20 space-y-4">
                            <h4 className="text-[11px] font-bold uppercase text-ink-500 tracking-wider">Contactos de Emergencia</h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <a href="tel:112" className="flex items-center justify-between p-4 bg-surface rounded-xl shadow-sm border border-line/10 active:bg-red-50 transition-all group">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-full bg-[var(--danger-tint)] flex items-center justify-center text-[var(--danger)]">
                                    <span className="material-symbols-outlined" aria-hidden="true">emergency</span>
                                  </div>
                                  <div>
                                    <p className="font-bold text-xs text-ink">Emergencias</p>
                                    <p className="text-[11px] text-ink-500">Atención nacional 24h</p>
                                  </div>
                                </div>
                                <span className="text-xl font-extrabold text-[var(--danger)]">112</span>
                              </a>

                              <a href="tel:061" className="flex items-center justify-between p-4 bg-surface rounded-xl shadow-sm border border-line/10 active:bg-blue-50 transition-all group">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-full bg-[#d7e2ff] flex items-center justify-center text-[#003f87]">
                                    <span className="material-symbols-outlined" aria-hidden="true">medical_services</span>
                                  </div>
                                  <div>
                                    <p className="font-bold text-xs text-ink">Urgencias Sanitarias</p>
                                    <p className="text-[11px] text-ink-500">Servicio de urgencias</p>
                                  </div>
                                </div>
                                <span className="text-xl font-extrabold text-brand-ink">061</span>
                              </a>
                            </div>
                          </motion.section>
                        </div>
                      ) : (
                        <div className="bg-surface rounded-2xl border border-line/30 p-12 text-center text-ink-500 space-y-4">
                          <div className="mx-auto w-16 h-16 rounded-full bg-[var(--sev-yellow-tint)] flex items-center justify-center">
                            <span
                              className="material-symbols-outlined text-3xl text-[var(--sev-yellow-deep)]"
                              style={{ fontVariationSettings: "'FILL' 1" }} aria-hidden="true">
                              warning
                            </span>
                          </div>
                          <div>
                            <h2 className="font-bold text-base text-ink">Selecciona una alerta para ver sus detalles</h2>
                            <p className="text-xs text-ink-500 mt-1">
                              {visibleAlerts.length > 0
                                ? 'Pulsa cualquiera de las alertas activas listadas abajo, o bien cualquier alerta en el mapa.'
                                : 'Puedes pulsar sobre cualquier alerta en el mapa o en la lista de avisos del mapa para ver sus detalles específicos.'}
                            </p>
                          </div>
                          {visibleAlerts.length > 0 && (
                            <div className="max-w-md mx-auto space-y-3">
                              <p className="text-[11px] font-bold uppercase text-ink-500 tracking-wider text-left border-b pb-1.5">Alertas activas ({visibleAlerts.length})</p>
                              <VirtualList
                                items={visibleAlerts}
                                getKey={alertKey}
                                estimateSize={alertRowSize}
                                gap={8}
                                className="flex flex-col gap-2 max-h-[280px] overflow-y-auto pr-1"
                                renderItem={(a) => (
                                  <button type="button"
                                    onClick={() => setSelectedAlert(a)}
                                    className="w-full text-left p-3 rounded-lg border border-line/30 hover:bg-canvas flex items-center justify-between gap-2 text-xs transition-all"
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <span
                                        aria-hidden="true"
                                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                        style={{ backgroundColor: `var(--sev-${a.severity})` }}
                                      />
                                      <span className="font-semibold text-ink line-clamp-1">{a.event} ({a.area})</span>
                                      {userZoneAlerts.some(z => z.id === a.id) && (
                                        <span className="text-xs font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-[#d7e2ff] text-[#003f87] flex-shrink-0">Tu zona</span>
                                      )}
                                    </span>
                                    <span className="material-symbols-outlined text-brand-ink text-sm" aria-hidden="true">chevron_right</span>
                                  </button>
                                )}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
  );
};
