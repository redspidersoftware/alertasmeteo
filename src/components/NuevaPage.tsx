import { AnimatePresence } from 'framer-motion';
import { AppHeader } from './AppHeader';
import { NowContext } from '../context/nowContext';
import { useNuevaState } from './nueva/useNuevaState';
import { NuevaContext } from './nueva/NuevaContext';
import { RecoveryScreen, AuthLoadingScreen } from './nueva/AuthRecovery';
import { LoginScreen } from './nueva/LoginScreen';
import { RegisterScreen } from './nueva/RegisterScreen';
import { Sidebar } from './nueva/Sidebar';
import { BottomNav } from './nueva/BottomNav';
import { MapTab } from './nueva/MapTab';
import { InfoTab } from './nueva/InfoTab';
import { AlertsTab } from './nueva/AlertsTab';
import { SettingsTab } from './nueva/SettingsTab';
import { LegalModals } from './nueva/LegalModals';
import { SupportModal } from './nueva/SupportModal';

export const NuevaPage = () => {
  const state = useNuevaState();
  const { user, recoveryMode, initializing, online, darkMode, toggleDarkMode, currentTab, selectedAlert, alertsLoading, refreshing, lastUpdatedAt, now, handleRefreshAlerts, filteredAlerts, topSeverity, authState } = state;

  return (
      <NuevaContext.Provider value={state}>
      <NowContext.Provider value={state.now}>
    <div className="font-['Hanken_Grotesk'] text-ink min-h-screen bg-canvas flex flex-col relative select-none">
      {/* Dynamic inline styles for design system values */}
      <style>{`
        /* .material-symbols-outlined, .login-card, .active-alert-indicator,
           .custom-scrollbar, .glass-panel y .glass-overlay ahora viven en
           src/index.css, tokenizados para modo claro y oscuro. */
        .urgent-pulse {
            animation: pulse-border 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
        }
        @keyframes pulse-border {
            0%, 100% { border-color: rgba(255, 152, 0, 0.4); }
            50% { border-color: rgba(255, 152, 0, 1); }
        }
        .raindrop {
            position: absolute;
            background: linear-gradient(to bottom, rgba(148,163,184,0) 0%, rgba(148,163,184,0.7) 100%);
            width: 1.5px;
            height: 40px;
            top: -50px;
            animation: fall linear infinite;
        }
        @keyframes fall {
            to {
                transform: translateY(350px) translateX(15px);
            }
        }
        .snowdrop {
            position: absolute;
            background: #93c5fd;
            border-radius: 50%;
            width: 4px;
            height: 4px;
            top: -10px;
            animation: fall-snow linear infinite;
            opacity: 0.8;
            box-shadow: 0 0 4px rgba(147,197,253,0.8);
        }
        @keyframes fall-snow {
            to { transform: translateY(350px) translateX(30px) rotate(360deg); }
        }
        .windline {
            position: absolute;
            background: linear-gradient(90deg, transparent, rgba(148, 163, 184, 0.7), transparent);
            height: 2px;
            width: 80px;
            left: -100px;
            animation: blow-wind linear infinite;
        }
        @keyframes blow-wind {
            to { transform: translateX(800px); }
        }
        @keyframes lightning {
            0%, 95%, 98% { background-color: transparent; }
            96%, 99% { background-color: rgba(148, 163, 184, 0.25); }
        }
        .lightning-flash {
            animation: lightning 6s infinite;
        }
      `}</style>

      {/* Helper Component for Rain */}
      {currentTab === 'alertas' && selectedAlert?.event?.toLowerCase().includes('lluvia') && (
        <div style={{ display: 'none' }}></div>
      )}

      {/* Aviso global de sin conexión (login, registro, ajustes, push…) */}
      {!online && (
        <div
          role="status"
          className="w-full flex items-center justify-center gap-2 bg-[var(--sev-orange)] text-white text-xs font-extrabold px-4 py-2 text-center"
        >
          <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">wifi_off</span>
          Sin conexión a internet · los datos pueden no estar actualizados
        </div>
      )}

      <AnimatePresence mode="wait">
        {recoveryMode ? (
          /* ======================================================== */
          /* ─────────── SET NEW PASSWORD (recovery link) ─────────── */
          /* ======================================================== */
          <RecoveryScreen />
        ) : initializing ? (
          /* ─────────── SESIÓN RESTAURÁNDOSE (sin parpadeo del login) ─────────── */
          <AuthLoadingScreen />
        ) : !user ? (
          authState === 'login' ? (
            /* ======================================================== */
            /* ─────────────── LOGIN SCREEN (STITCH STYLE) ───────────── */
            /* ======================================================== */
            <LoginScreen />
          ) : (
            /* ======================================================== */
            /* ─────────────── REGISTER SCREEN (STITCH STYLE) ────────── */
            /* ======================================================== */
            <RegisterScreen />
          )
        ) : (
          /* ======================================================== */
          /* ─────────────── MAIN VIEW CONTAINER (WITH TABS) ───────── */
          /* ======================================================== */
          <div key="app-shell" className="flex flex-col flex-grow w-full min-h-screen">
            {/* Skip-link: primer elemento enfocable con Tab */}
            <a
              href="#contenido"
              className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[60] focus:bg-surface focus:text-brand-ink focus:px-4 focus:py-2 focus:rounded-lg focus:shadow-lg focus:text-sm focus:font-bold"
            >
              Saltar al contenido principal
            </a>

            {/* Content Body: Sidebar Navigation + Tab Contents */}
            <div className="flex-grow flex flex-row relative min-h-[100dvh]">
              
              {/* ── LEFT DESKTOP SIDEBAR NAVIGATION (ICON-ONLY) ── */}
              <Sidebar />

              {/* ── TAB VIEW CONTENTS ── */}
              <main id="contenido" tabIndex={-1} className="flex-grow px-4 sm:px-6 lg:px-8 pt-0 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-6 overflow-y-auto w-full max-w-[1600px] mx-auto focus:outline-none">
                <AppHeader
                  eyebrow={
                    currentTab === 'map' ? 'Monitorización en tiempo real' :
                    currentTab === 'info' ? 'Centro de información' :
                    currentTab === 'alertas' ? 'Detalle de alerta' : 'Tu cuenta'
                  }
                  title={
                    currentTab === 'map' ? 'Mapa de Alertas' :
                    currentTab === 'info' ? 'Información y Soporte' :
                    currentTab === 'alertas' ? (selectedAlert?.event || 'Alertas Activas') : 'Ajustes'
                  }
                  alertCount={filteredAlerts.length}
                  topSeverity={topSeverity}
                  lastUpdatedAt={lastUpdatedAt}
                  now={now}
                  refreshing={refreshing}
                  loading={alertsLoading}
                  onRefresh={() => void handleRefreshAlerts()}
                  darkMode={darkMode}
                  onToggleDarkMode={toggleDarkMode}
                />
                <div className="pt-4 sm:pt-6 lg:pt-8">
                <AnimatePresence mode="wait">
                  {currentTab === 'map' && <MapTab />}

                  {currentTab === 'info' && <InfoTab />}

                  {currentTab === 'alertas' && <AlertsTab />}

                  {currentTab === 'settings' && <SettingsTab />}
                </AnimatePresence>
                </div>
              </main>

              {/* ── BOTTOM MOBILE NAVIGATION BAR ── */}
              <BottomNav />

            </div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Terms of Service Modal ────────────────────────────── */}
      <LegalModals />

      {/* ── Technical Support Modal ──────────────────────────────── */}
      <SupportModal />
    </div>
        </NowContext.Provider>
      </NuevaContext.Provider>
  );
};
