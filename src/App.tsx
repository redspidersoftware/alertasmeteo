import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageProvider';
import { NuevaPage } from './components/NuevaPage';
import { DonationSection } from './components/DonationSection';
import { AppShellSkeleton } from './components/Skeleton';
import { MotionConfig } from 'framer-motion';
import { Landing3D } from './components/Landing3D.tsx';

const EulaPage = lazy(() =>
  import('./components/EulaPage').then((m) => ({ default: m.EulaPage }))
);
const UnsubscribePage = lazy(() =>
  import('./components/UnsubscribePage').then((m) => ({ default: m.UnsubscribePage }))
);
const AdminPage = lazy(() =>
  import('./components/AdminPage').then((m) => ({ default: m.AdminPage }))
);

const RouteFallback = () => <AppShellSkeleton />;

/** Al cambiar de ruta, vuelve al inicio (antes se perdía el scroll). */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** Pantalla principal (login/registro + app con pestañas) y su deep-link /nueva (OAuth). */
const Home = () => (
  <MotionConfig reducedMotion="user">
    <LanguageProvider>
      <AuthProvider>
        <NuevaPage />
        <DonationSection isFixed={true} />
      </AuthProvider>
    </LanguageProvider>
  </MotionConfig>
);

function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route
            path="/eula"
            element={
              <LanguageProvider>
                <EulaPage />
              </LanguageProvider>
            }
          />
          <Route
            path="/unsubscribe"
            element={
              <LanguageProvider>
                <UnsubscribePage />
              </LanguageProvider>
            }
          />
          <Route
            path="/admin"
            element={
              <MotionConfig reducedMotion="user">
                <AdminPage />
              </MotionConfig>
            }
          />
          <Route path="/" element={<Home />} />
          {/* Deep-link del OAuth de Google (AuthContext usa /nueva como redirectTo) */}
          <Route path="/nueva" element={<Home />} />
          {/* Landing page con efecto 3D */}
          <Route path="/landing-3d" element={<Landing3D />} />
          {/* Cualquier otra URL → home (antes mostraba la home sin redirigir) */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
export default App;
