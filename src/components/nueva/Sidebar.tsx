import { useNueva } from './NuevaContext';

export const Sidebar = () => {
  const { logout, darkMode, toggleDarkMode, currentTab, setCurrentTab, filteredAlerts, alertBadgeBg } = useNueva();

  return (
              <aside className="hidden md:flex flex-col bg-surface-3 border-r border-line/20 w-16 lg:w-20 py-6 items-center justify-between flex-shrink-0 z-10">
                <nav aria-label="Navegación principal" className="flex flex-col gap-5 items-center w-full">
                  <button
                    type="button"
                    onClick={() => setCurrentTab('map')}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${
                      currentTab === 'map'
                        ? 'bg-brand-500 text-white shadow-md'
                        : 'text-ink-700 hover:bg-surface-2 hover:text-ink'
                    }`}
                    title="Mapa de Alertas"
                    aria-label="Mapa de Alertas"
                    aria-current={currentTab === 'map' ? 'page' : undefined}
                  >
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'map' ? 1 : 0}` }} aria-hidden="true">map</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentTab('info')}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${
                      currentTab === 'info'
                        ? 'bg-brand-500 text-white shadow-md'
                        : 'text-ink-700 hover:bg-surface-2 hover:text-ink'
                    }`}
                    title="Información y Soporte"
                    aria-label="Información y Soporte"
                    aria-current={currentTab === 'info' ? 'page' : undefined}
                  >
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'info' ? 1 : 0}` }} aria-hidden="true">info</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentTab('alertas')}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all relative ${
                      currentTab === 'alertas'
                        ? 'bg-brand-500 text-white shadow-md'
                        : 'text-ink-700 hover:bg-surface-2 hover:text-ink'
                    }`}
                    title="Detalle de Alertas"
                    aria-label={filteredAlerts.length > 0 ? `Detalle de Alertas, ${filteredAlerts.length} activas` : 'Detalle de Alertas'}
                    aria-current={currentTab === 'alertas' ? 'page' : undefined}
                  >
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'alertas' ? 1 : 0}` }} aria-hidden="true">notifications_active</span>
                    {filteredAlerts.length > 0 && (
                      <span
                        aria-hidden="true"
                        className={`absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold leading-none text-white flex items-center justify-center ring-2 ring-surface-3 ${alertBadgeBg}`}
                      >
                        {filteredAlerts.length > 9 ? '9+' : filteredAlerts.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setCurrentTab('settings')}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${
                      currentTab === 'settings'
                        ? 'bg-brand-500 text-white shadow-md'
                        : 'text-ink-700 hover:bg-surface-2 hover:text-ink'
                    }`}
                    title="Ajustes"
                    aria-label="Ajustes"
                    aria-current={currentTab === 'settings' ? 'page' : undefined}
                  >
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'settings' ? 1 : 0}` }} aria-hidden="true">settings</span>
                  </button>
                </nav>

                <div className="flex flex-col gap-4 items-center">
                  <button
                    type="button"
                    onClick={toggleDarkMode}
                    className="w-11 h-11 rounded-xl hover:bg-surface-2 text-ink-700 flex items-center justify-center transition-colors"
                    title={darkMode ? 'Modo claro' : 'Modo oscuro'}
                    aria-label={darkMode ? 'Desactivar modo oscuro' : 'Activar modo oscuro'}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">{darkMode ? 'light_mode' : 'dark_mode'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (confirm('¿Desea cerrar sesión?')) {
                        await logout();
                      }
                    }}
                    className="w-11 h-11 rounded-xl hover:bg-[var(--danger-tint)] text-[var(--danger)] flex items-center justify-center transition-colors"
                    title="Cerrar sesión"
                    aria-label="Cerrar sesión"
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">logout</span>
                  </button>
                </div>
              </aside>
  );
};
