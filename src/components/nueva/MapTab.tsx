import { useNueva } from './NuevaContext';
import { Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Countdown, VigenciaBar, NuevaBadge } from '../AlertDynamics';
import { EmptyState } from '../EmptyState';
import { AnimatedCount } from '../AnimatedCount';
import { AlertCardSkeleton, MapSkeleton, Skeleton } from '../Skeleton';
import { VirtualList } from '../VirtualList';
import { getAlertTiming } from '../../hooks/useAlertDynamics';
import { severityCard, severityKey, severityLabel } from '../../theme/severity';
import { lazy } from 'react';

type AlertRow = ReturnType<typeof useNueva>['alertRows'][number];

const rowKey = (row: AlertRow) => row.key;
const estimateRowSize = (row: AlertRow) => (row.kind === 'zone' ? 32 : 132);
const listScrollClass = 'flex flex-col gap-3 overflow-y-auto max-h-[350px] md:max-h-[450px] lg:max-h-[600px] pr-1.5 custom-scrollbar';

// Leaflet pesa ~150 kB: se carga solo cuando toca pintar el mapa
const MapView = lazy(() => import('../MapView').then((m) => ({ default: m.MapView })));

export const MapTab = () => {
  const { user, darkMode, setCurrentTab, setSelectedAlert, videoReady, setVideoReady, expandedCardId, setExpandedCardId, alerts, alertsLoading, alertsError, refreshing, now, handleRefreshAlerts, setZoneOnly, zoneStatus, hasZone, effectiveZoneOnly, visibleAlerts, alertRows } = useNueva();

  return (
                    <motion.div
                      key="tab-map"
                      initial={{ opacity: 0, y: 8, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.99, transition: { duration: 0.15 } }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="flex flex-col lg:flex-row gap-6 h-full"
                    >
                      <div className="flex-grow w-full lg:w-2/3 flex flex-col gap-6">
                        {/* Map Container */}
                        <section className="w-full h-[400px] md:h-[500px] lg:h-[600px] relative rounded-xl overflow-hidden shadow-md bg-surface-2 border border-line/30">
                          <div className="absolute inset-0 z-0">
                            <Suspense fallback={<MapSkeleton />}>
                              <MapView
                                alerts={alerts}
                                darkMode={darkMode}
                                onSelectAlert={(alert) => {
                                  setSelectedAlert(alert);
                                  setCurrentTab('alertas');
                                }}
                              />
                            </Suspense>
                          </div>
                          {/* Zoom + "Mi ubicación" se renderizan dentro de MapView (MapControls, conectados vía useMap) */}
                          <div className="absolute left-4 bottom-4 z-10 glass-overlay px-4 py-2.5 rounded-xl shadow-sm">
                            <h4 className="text-[11px] font-bold uppercase tracking-widest text-ink-700 mb-1.5">
                              RIESGO METEOROLÓGICO
                            </h4>
                            <div className="flex gap-4">
                              <div className="flex items-center gap-1.5">
                                <div className="w-2.5 h-2.5 rounded-full bg-[var(--sev-red)]" aria-hidden="true"></div>
                                <span className="text-[11px] font-extrabold uppercase text-[var(--danger)]">EXTREMO</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <div className="w-2.5 h-2.5 rounded-full bg-[var(--sev-orange)]" aria-hidden="true"></div>
                                <span className="text-[11px] font-extrabold uppercase text-[var(--sev-orange-ink)]">IMPORTANTE</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <div className="w-2.5 h-2.5 rounded-full bg-[var(--sev-yellow)]" aria-hidden="true"></div>
                                <span className="text-[11px] font-extrabold uppercase text-[var(--sev-yellow-deep)]">RIESGO</span>
                              </div>
                            </div>
                          </div>
                        </section>

                        {/* Radar Satelital */}
                        <section className="w-full">
                          <div className="flex justify-between items-end mb-2">
                            <h2 className="text-xl font-bold text-brand-ink">Radar Satelital</h2>
                          </div>
                          <div className="relative rounded-lg overflow-hidden shadow-lg bg-surface-2 border border-line/30 aspect-video">
                            {!videoReady && (
                              <div className="absolute inset-0 z-10 bg-surface-2">
                                <Skeleton className="absolute inset-0 rounded-none" />
                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                                  <span className="material-symbols-outlined text-brand-ink text-3xl" aria-hidden="true">satellite_alt</span>
                                  <p className="text-xs font-bold text-ink-500">Cargando radar…</p>
                                </div>
                              </div>
                            )}
                            <video
                              autoPlay
                              loop
                              muted
                              playsInline
                              controls
                              aria-label="Radar satelital animado de Europa"
                              preload="metadata"
                              onCanPlay={() => setVideoReady(true)}
                              onLoadedData={() => setVideoReady(true)}
                              className="w-full h-full object-cover block"
                            >
                              <source src="https://api.met.no/weatherapi/geosatellite/1.4/europe.mp4" type="video/mp4" />
                              Tu navegador no soporta videos.
                            </video>
                          </div>
                        </section>
                      </div>

                      {/* Alerts list */}
                      <aside className="w-full lg:w-1/3 flex flex-col gap-4">
                        <div className="flex justify-between items-center gap-2 border-b border-line/20 pb-2">
                          <div className="min-w-0">
                            <h2 className="text-sm font-extrabold text-brand-ink tracking-tight uppercase">Alertas Activas</h2>
                            <p className="text-xs font-bold text-ink-500 truncate">
                              {alertsLoading ? (
                                'Cargando alertas…'
                              ) : (
                                <>
                                  <AnimatedCount value={visibleAlerts.length} />
                                  {' '}{visibleAlerts.length === 1 ? 'aviso' : 'avisos'} en curso
                                  {effectiveZoneOnly && ' · tu zona'}
                                </>
                              )}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setZoneOnly(v => !v)}
                            disabled={!hasZone || zoneStatus === 'loading'}
                            aria-pressed={effectiveZoneOnly}
                            title={
                              zoneStatus === 'error'
                                ? 'No se pudo cargar tu zona: se muestran todas las alertas'
                                : hasZone
                                  ? 'Filtrar la lista por tu código postal'
                                  : 'Sin zona asociada a tu código postal'
                            }
                            className={`flex-shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-extrabold uppercase tracking-wide border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:opacity-50 disabled:cursor-not-allowed ${
                              effectiveZoneOnly
                                ? 'bg-[#d7e2ff] border-[#d7e2ff] text-[#003f87]'
                                : 'bg-surface border-line/40 text-ink-700 hover:border-brand/40'
                            }`}
                          >
                            <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">
                              {zoneStatus === 'loading' ? 'hourglass_empty' : 'location_on'}
                            </span>
                            {zoneStatus === 'loading' ? 'Cargando…' : 'Mi zona'}
                          </button>
                        </div>
                        {zoneStatus === 'error' && (
                          <p role="status" className="text-[11px] font-semibold text-[var(--danger-ink)] flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm" aria-hidden="true">error</span>
                            No se pudo cargar tu zona (CP {user?.postalCode || '—'}): se muestran todas las alertas.
                          </p>
                        )}
                        <p className="sr-only" role="status" aria-live="polite">
                          {alertsLoading
                            ? 'Cargando alertas'
                            : alertsError && alerts.length === 0
                              ? 'No se pudieron cargar las alertas'
                              : `${visibleAlerts.length} alertas activas`}
                        </p>

                        {alertsError && alerts.length > 0 && (
                          <div role="status" className="bg-[var(--sev-yellow-tint)] border border-[rgb(var(--sev-yellow-rgb)/0.4)] text-[var(--sev-yellow-ink)] rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-2">
                            <span className="material-symbols-outlined text-sm" aria-hidden="true">cloud_off</span>
                            Sin conexión · mostrando datos guardados
                          </div>
                        )}
                        {alertsLoading ? (
                          <div className={listScrollClass}>
                            {[0, 1, 2].map((i) => (
                              <AlertCardSkeleton key={i} />
                            ))}
                          </div>
                        ) : alertsError && alerts.length === 0 ? (
                          <div className="bg-[var(--danger-tint)] border border-[rgb(var(--sev-red-rgb)/0.25)] rounded-xl p-8 text-center text-[var(--danger-ink)]">
                            <span className="material-symbols-outlined text-3xl text-[var(--sev-red)] mb-2" aria-hidden="true">cloud_off</span>
                            <p className="text-sm font-semibold">No se pudo conectar</p>
                            <p className="text-xs opacity-80 mt-1">Comprueba tu conexión e inténtalo de nuevo.</p>
                            <button
                              type="button"
                              onClick={() => void handleRefreshAlerts()}
                              disabled={refreshing}
                              className="mt-4 px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand-600 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                            >
                              {refreshing ? 'Reintentando…' : 'Reintentar'}
                            </button>
                          </div>
                        ) : visibleAlerts.length === 0 ? (
                          <div className={listScrollClass}>
                            {effectiveZoneOnly ? (
                              <EmptyState
                                icon="location_on"
                                title="Sin alertas en tu zona"
                                description={`No hay avisos vigentes para tu código postal (${user?.postalCode || '—'}) ahora mismo. Puedes ver el resto de alertas del país.`}
                                primaryAction={{ label: 'Ver todas las alertas', onClick: () => setZoneOnly(false) }}
                              />
                            ) : (
                              <EmptyState
                                icon="check_circle"
                                tone="success"
                                title="Sin alertas activas"
                                description="No hay avisos meteorológicos vigentes ahora mismo. Te avisaremos en cuanto AEMET publique uno nuevo."
                                primaryAction={{ label: 'Actualizar alertas', onClick: () => void handleRefreshAlerts() }}
                                secondaryAction={{ label: 'Ir a Ajustes', onClick: () => setCurrentTab('settings') }}
                              />
                            )}
                          </div>
                        ) : (
                          <VirtualList
                            items={alertRows}
                            getKey={rowKey}
                            estimateSize={estimateRowSize}
                            gap={12}
                            className={listScrollClass}
                            renderItem={(row, { virtualized }) => {
                              if (row.kind === 'zone') {
                                return (
                                  <motion.div
                                    key={row.key}
                                    initial={{ opacity: 0, y: -4 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, transition: { duration: 0.12 } }}
                                    className={`${virtualized ? '' : 'sticky top-0 z-10'} -mx-1 px-1 pt-1 pb-0.5 bg-canvas/95 backdrop-blur-sm flex items-center justify-between gap-2`}
                                  >
                                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-ink-500 truncate">
                                      {row.zone}
                                    </span>
                                    <span className="ui-chip shrink-0">
                                      <AnimatedCount value={row.count} />
                                    </span>
                                  </motion.div>
                                );
                              }

                              const alert = row.alert;
                              const idx = row.index;
                              const sevKey = severityKey(alert.severity);
                              const sevStyle = severityCard(alert.severity);
                              const badgeText = severityLabel(alert.severity);

                              let iconName = 'warning';
                              const evt = alert.event?.toLowerCase() || '';
                              if (evt.includes('lluvia')) iconName = 'rainy';
                              else if (evt.includes('tormenta')) iconName = 'thunderstorm';
                              else if (evt.includes('nieve') || evt.includes('nevad')) iconName = 'ac_unit';
                              else if (evt.includes('temperatura') || evt.includes('calor') || evt.includes('frío') || evt.includes('hielo')) iconName = 'device_thermostat';
                              else if (evt.includes('viento') || evt.includes('costero') || evt.includes('galerna') || evt.includes('oleaje')) iconName = 'air';

                              const timing = getAlertTiming(alert.sent, alert.expires, now);
                              const isExpanded = expandedCardId === alert.id;

                              return (
                                <motion.article
                                  key={alert.id}
                                  layout
                                  initial={{ opacity: 0, y: 12 }}
                                  animate={{
                                    opacity: 1,
                                    y: 0,
                                    transition: { duration: 0.3, delay: Math.min(idx * 0.05, 0.4) },
                                  }}
                                  exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.18 } }}
                                  className="relative bg-surface rounded-xl shadow-sm border border-line/30 flex flex-shrink-0 min-h-[120px] overflow-hidden hover:shadow-md transition-shadow duration-200 group"
                                >
                                  <div aria-hidden="true" className={`active-alert-indicator ${sevStyle.bar} ${timing.urgent ? 'urgent-bar-pulse' : ''}`}></div>
                                  {/* Aro de severidad al hacer hover */}
                                  <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 border-2 opacity-0 group-hover:opacity-90 transition-opacity"
                                    style={{ borderColor: `var(--sev-${sevKey})` }}
                                  />
                                  <div className="p-4 flex-grow flex flex-col justify-between min-w-0">
                                    <div>
                                      <div className="flex justify-between items-start mb-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tracking-wider ${sevStyle.chip}`}>
                                            {badgeText}
                                          </span>
                                          {timing.isNew && <NuevaBadge />}
                                        </div>
                                        <span className={`material-symbols-outlined ${sevStyle.icon} group-hover:scale-110 transition-transform`} aria-hidden="true">
                                          {iconName}
                                        </span>
                                      </div>
                                      <h3 className="text-sm font-bold text-ink mb-1 leading-snug">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedAlert(alert);
                                            setCurrentTab('alertas');
                                          }}
                                          aria-label={`Ver alerta de ${alert.event} en ${alert.area}`}
                                          className="text-left w-full rounded-md hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                                        >
                                          <span className="line-clamp-1">{alert.event}</span>
                                        </button>
                                      </h3>
                                      <p className="text-xs font-semibold text-ink-700 line-clamp-2">
                                        {alert.area}
                                      </p>
                                    </div>
                                    <div>
                                      <div className="flex items-center justify-between gap-1.5 text-ink-700 mt-3 border-t border-line/10 pt-2 text-[11px] font-semibold">
                                        <span className="flex items-center gap-1.5 min-w-0">
                                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">schedule</span>
                                          <span className="truncate">
                                            <Countdown timing={timing} />
                                          </span>
                                        </span>
                                        <button
                                          type="button"
                                          aria-expanded={isExpanded}
                                          aria-controls={`alert-desc-${alert.id}`}
                                          aria-label={isExpanded ? 'Ocultar descripción de la alerta' : 'Ver descripción de la alerta'}
                                          onClick={() => setExpandedCardId(isExpanded ? null : alert.id)}
                                          className="flex-shrink-0 flex items-center justify-center w-6 h-6 rounded-md text-brand-ink hover:bg-brand-100/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                        >
                                          <span
                                            className="material-symbols-outlined text-[16px] transition-transform duration-200"
                                            style={{ transform: isExpanded ? 'rotate(180deg)' : 'none' }} aria-hidden="true">
                                            expand_more
                                          </span>
                                        </button>
                                      </div>

                                      {/* C1 — Acordeón in-situ con la descripción */}
                                      <AnimatePresence initial={false}>
                                        {isExpanded && (
                                          <motion.div
                                            id={`alert-desc-${alert.id}`}
                                            role="region"
                                            aria-label={`Descripción de ${alert.event}`}
                                            initial={{ height: 0, opacity: 0 }}
                                            animate={{ height: 'auto', opacity: 1 }}
                                            exit={{ height: 0, opacity: 0 }}
                                            transition={{ duration: 0.25, ease: 'easeInOut' }}
                                            className="overflow-hidden"
                                          >
                                            <p className="pt-2 text-xs leading-relaxed text-ink-700">
                                              {alert.description || 'Sin descripción detallada disponible en el boletín técnico.'}
                                            </p>
                                          </motion.div>
                                        )}
                                      </AnimatePresence>

                                      {/* B2 — Vigencia consumida a sangre de la tarjeta */}
                                      <VigenciaBar progress={timing.progress} className="-mx-4 -mb-4 mt-3" />
                                    </div>
                                  </div>
                                </motion.article>
                              );
                            }}
                          />
                        )}
                      </aside>
                    </motion.div>
  );
};
