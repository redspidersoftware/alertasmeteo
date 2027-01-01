import { useNueva } from './NuevaContext';
import { motion } from 'framer-motion';

export const BottomNav = () => {
  const { currentTab, setCurrentTab, activeAlertCount, alertBadgeBg } = useNueva();

  return (
              <nav aria-label="Navegación principal" className="fixed bottom-0 left-0 w-full z-50 flex justify-around items-center h-[calc(4rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] bg-surface border-t border-line/30 shadow-lg md:hidden">
                <button
                  type="button"
                  onClick={() => setCurrentTab('map')}
                  aria-current={currentTab === 'map' ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center px-4 py-1.5 rounded-xl transition-colors ${
                    currentTab === 'map' ? 'text-brand-ink' : 'text-ink-500 hover:text-ink'
                  }`}
                >
                  {currentTab === 'map' && (
                    <motion.span
                      layoutId="nav-active-pill"
                      className="absolute inset-0 rounded-xl bg-brand/10"
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    />
                  )}
                  <span className="relative material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'map' ? 1 : 0}` }} aria-hidden="true">map</span>
                  <span className="relative text-[11px] font-bold mt-0.5">Mapa</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentTab('info')}
                  aria-current={currentTab === 'info' ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center px-4 py-1.5 rounded-xl transition-colors ${
                    currentTab === 'info' ? 'text-brand-ink' : 'text-ink-500 hover:text-ink'
                  }`}
                >
                  {currentTab === 'info' && (
                    <motion.span
                      layoutId="nav-active-pill"
                      className="absolute inset-0 rounded-xl bg-brand/10"
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    />
                  )}
                  <span className="relative material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'info' ? 1 : 0}` }} aria-hidden="true">info</span>
                  <span className="relative text-[11px] font-bold mt-0.5">Info</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentTab('alertas')}
                  aria-label={activeAlertCount > 0 ? `Alertas, ${activeAlertCount} activas` : 'Alertas'}
                  aria-current={currentTab === 'alertas' ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center px-4 py-1.5 rounded-xl transition-colors ${
                    currentTab === 'alertas' ? 'text-brand-ink' : 'text-ink-500 hover:text-ink'
                  }`}
                >
                  {currentTab === 'alertas' && (
                    <motion.span
                      layoutId="nav-active-pill"
                      className="absolute inset-0 rounded-xl bg-brand/10"
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    />
                  )}
                  <span className="relative flex items-center justify-center">
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'alertas' ? 1 : 0}` }} aria-hidden="true">notifications_active</span>
                    {activeAlertCount > 0 && (
                      <span
                        aria-hidden="true"
                        className={`absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold leading-none text-white flex items-center justify-center ring-2 ring-surface ${alertBadgeBg}`}
                      >
                        {activeAlertCount > 9 ? '9+' : activeAlertCount}
                      </span>
                    )}
                  </span>
                  <span className="relative text-[11px] font-bold mt-0.5">Alertas</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentTab('settings')}
                  aria-current={currentTab === 'settings' ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center px-4 py-1.5 rounded-xl transition-colors ${
                    currentTab === 'settings' ? 'text-brand-ink' : 'text-ink-500 hover:text-ink'
                  }`}
                >
                  {currentTab === 'settings' && (
                    <motion.span
                      layoutId="nav-active-pill"
                      className="absolute inset-0 rounded-xl bg-brand/10"
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    />
                  )}
                  <span className="relative material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'settings' ? 1 : 0}` }} aria-hidden="true">settings</span>
                  <span className="relative text-[11px] font-bold mt-0.5">Ajustes</span>
                </button>
              </nav>
  );
};
