import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getAlerts, getNationalPrediction } from '../services/aemet';
import { saveAlertsCache, loadAlertsCache } from '../services/alertsCache';
import { filterAlertsByPreferences } from '../services/alertFilter';
import { updateUser, saveUser, validatePostalCode } from '../services/userService';
import { supabase } from '../lib/supabase';
import type { WeatherAlert, NationalPrediction } from '../types';
import { motion, AnimatePresence } from 'framer-motion';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { useDarkMode } from '../hooks/useDarkMode';
import { useModalFocus } from '../hooks/useModalFocus';
import { getAlertTiming } from '../hooks/useAlertDynamics';
import { Countdown, VigenciaBar, NuevaBadge } from './AlertDynamics';
import { AppHeader } from './AppHeader';
import { EmptyState } from './EmptyState';
import { AnimatedCount } from './AnimatedCount';
import { AlertCardSkeleton, MapSkeleton, Skeleton } from './Skeleton';
import { AuthBackdrop } from './AuthBackdrop';
import { SEVERITY_LABEL, SEVERITY_RANK } from '../theme/severity';

// Leaflet pesa ~150 kB: se carga solo cuando toca pintar el mapa
const MapView = lazy(() => import('./MapView').then((m) => ({ default: m.MapView })));

type Tab = 'map' | 'info' | 'alertas' | 'settings';
type AuthState = 'login' | 'register';

interface SupportState { sending: boolean; ok: boolean; error: string | null }
const IDLE_SUPPORT: SupportState = { sending: false, ok: false, error: null };

const SupportFeedback = ({ state }: { state: SupportState }) => (
  <>
    {state.ok && (
      <p className="text-xs text-green-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2.5 flex items-start gap-2" role="status">
        <span className="material-symbols-outlined text-sm text-green-600 mt-0.5">check_circle</span>
        Mensaje enviado correctamente. Te contactaremos pronto.
      </p>
    )}
    {state.error && (
      <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5 flex items-start gap-2" role="alert">
        <span className="material-symbols-outlined text-sm text-red-500 mt-0.5">error</span>
        {state.error}
      </p>
    )}
  </>
);

// Clases de severidad para las tarjetas de la lista (literales completos:
// Tailwind solo genera las clases que ve en el fuente, nada dinámico).
const severityCardClass: Record<string, { bar: string; chip: string; icon: string }> = {
    red: { bar: 'bg-[var(--sev-red)]', chip: 'text-white bg-[var(--sev-red)]', icon: 'text-[var(--sev-red)]' },
    orange: { bar: 'bg-[var(--sev-orange)]', chip: 'text-white bg-[var(--sev-orange)]', icon: 'text-[var(--sev-orange)]' },
    yellow: { bar: 'bg-[var(--sev-yellow)]', chip: 'text-[var(--sev-yellow-ink)] bg-[var(--sev-yellow-tint)]', icon: 'text-[var(--sev-yellow)]' },
    green: { bar: 'bg-[var(--sev-green)]', chip: 'text-white bg-[var(--sev-green)]', icon: 'text-[var(--sev-green)]' },
    unknown: { bar: 'bg-ink-300', chip: 'text-ink-700 bg-surface-2', icon: 'text-ink-500' },
};

export const NuevaPage = () => {
  const { user, login, loginWithGoogle, logout, refreshProfile, resetPassword, updatePassword, recoveryMode, clearRecoveryMode, initializing } = useAuth();
  const { status: pushStatus, error: pushError, subscribe: pushSubscribe, unsubscribe: pushUnsubscribe } = usePushNotifications(user?.id ?? null);
  const online = useOnlineStatus();
  const { installState, install: installApp, isIOS } = useInstallPrompt();
  const { dark: darkMode, toggle: toggleDarkMode } = useDarkMode();

  // Modales de servicio
  const [showToSModal, setShowToSModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);

  // Accesibilidad de los modales (Escape, foco atrapado, foco de vuelta)
  const tosPanelRef = useRef<HTMLDivElement>(null);
  const privacyPanelRef = useRef<HTMLDivElement>(null);
  const supportPanelRef = useRef<HTMLDivElement>(null);
  const closeToSModal = useCallback(() => setShowToSModal(false), []);
  const closePrivacyModal = useCallback(() => setShowPrivacyModal(false), []);
  const closeSupportModal = useCallback(() => setShowSupportModal(false), []);
  useModalFocus(showToSModal, closeToSModal, tosPanelRef);
  useModalFocus(showPrivacyModal, closePrivacyModal, privacyPanelRef);
  useModalFocus(showSupportModal, closeSupportModal, supportPanelRef);

  // Formularios de soporte (pestaña Info y modal)
  const [infoSupport, setInfoSupport] = useState<SupportState>(IDLE_SUPPORT);
  const [modalSupport, setModalSupport] = useState<SupportState>(IDLE_SUPPORT);

  const sendSupportForm = async (form: HTMLFormElement, set: (u: (s: SupportState) => SupportState) => void) => {
    const fd = new FormData(form);
    const replyTo = String(fd.get('email') || '').trim();
    const subject = String(fd.get('subject') || '').trim();
    const message = String(fd.get('message') || '').trim();
    if (!replyTo || !subject || !message) {
      set(() => ({ sending: false, ok: false, error: 'Completa email, asunto y mensaje.' }));
      return;
    }
    set(() => ({ sending: true, ok: false, error: null }));
    try {
      const { data, error } = await supabase.functions.invoke('send-confirmation', {
        body: { type: 'contact', name: user?.name || 'Usuario', email: replyTo, subject, message },
      });
      if (error) throw error;
      if (data && data.success === false) throw new Error(data.error || 'Error al enviar el mensaje');
      set(() => ({ sending: false, ok: true, error: null }));
      form.reset();
    } catch (err) {
      set(() => ({
        sending: false,
        ok: false,
        error: err instanceof Error && err.message ? err.message : 'Error al enviar el mensaje. Inténtalo de nuevo.',
      }));
    }
  };
  
  // Navigation State
  const [currentTab, setCurrentTab] = useState<Tab>('map');
  const [authState, setAuthState] = useState<AuthState>('login');
  const [selectedAlert, setSelectedAlert] = useState<WeatherAlert | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  // Tarjeta de la lista con descripción expandida (acordeón in-situ)
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);

  // Login Form State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(''); // phone acts as password
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // "¿Olvidaste tu contraseña?" → envío de email de recuperación
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotState, setForgotState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [forgotError, setForgotError] = useState<string | null>(null);

  // Contraseña nueva tras abrir un enlace de recuperación (PASSWORD_RECOVERY)
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');

  // Register Form State
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPostalCode, setRegPostalCode] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regTerms, setRegTerms] = useState(false);
  const [regSuccess, setRegSuccess] = useState(false);

  // Alerts State
  const [alerts, setAlerts] = useState<WeatherAlert[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // Alerts in the user's own postal code zone
  const [userZoneAlerts, setUserZoneAlerts] = useState<WeatherAlert[]>([]);

  // National Prediction State
  const [prediction, setPrediction] = useState<NationalPrediction | null>(null);
  const [predictionError, setPredictionError] = useState(false);
  const [predictionLoading, setPredictionLoading] = useState(false);

  const loadPrediction = useCallback(async () => {
    setPredictionLoading(true);
    setPredictionError(false);
    try {
      const data = await getNationalPrediction();
      if (data) {
        setPrediction(data);
      } else {
        setPredictionError(true);
      }
    } catch {
      setPredictionError(true);
    } finally {
      setPredictionLoading(false);
    }
  }, []);

  // Settings view local states (bound to Supabase profile)
  const [prefSeverities, setPrefSeverities] = useState<string[]>(['yellow', 'orange', 'red']);
  const [prefPhenomena, setPrefPhenomena] = useState<string[]>(['viento', 'lluvia', 'nieve']);
  const [postalCodeInput, setPostalCodeInput] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  // Feedback inline del guardado de ajustes (sustituye a window.alert)
  const [saveStatus, setSaveStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  // Id de la alerta cuyo enlace se acaba de copiar (feedback "✓ copiado")
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

  // Fonts & Material Symbols are loaded globally from index.html

  // Reloj para el "actualizado hace X min"
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Fetch real AEMET alerts (exclude green/Minor and non-Spanish).
  // Si falla (sin conexión, worker caído) se usa la última copia guardada.
  const loadAlerts = useCallback(async () => {
    try {
      const data = await getAlerts();
      const relevant = data.filter(a => a.severity !== 'green' && a.language.startsWith('es'));
      setAlerts(relevant);
      setAlertsError(false);
      const updatedAt = Date.now();
      setLastUpdatedAt(updatedAt);
      setNow(updatedAt);
      saveAlertsCache(relevant);
    } catch (error) {
      console.error('[Alerts] No se pudieron cargar las alertas:', error);
      const cached = loadAlertsCache();
      if (cached) {
        setAlerts(cached.alerts);
        setLastUpdatedAt(cached.savedAt);
      }
      setAlertsError(true);
    } finally {
      setAlertsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadAlerts();
    const interval = setInterval(() => void loadAlerts(), 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [user, loadAlerts]);

  const handleRefreshAlerts = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadAlerts();
    } finally {
      setRefreshing(false);
    }
  }, [loadAlerts]);

  // When alerts or user postal code change, compute user zone alerts
  // (con estados de carga/error: antes la query fallaba en silencio)
  const [zoneOnly, setZoneOnly] = useState(false);
  const [zoneStatus, setZoneStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  useEffect(() => {
    if (!user?.postalCode || alerts.length === 0) {
      setUserZoneAlerts([]);
      setZoneStatus('idle');
      return;
    }
    let cancelled = false;
    setZoneStatus('loading');
    (async () => {
      try {
        const { data: mappingData, error } = await supabase
          .from('postal_code_mapping')
          .select('aemet_zone_name')
          .eq('postal_code', user.postalCode);
        if (cancelled) return;
        if (error) throw error;
        if (!mappingData || mappingData.length === 0) {
          setUserZoneAlerts([]);
          setZoneStatus('idle');
          return;
        }
        const userZones = new Set(mappingData.map((m: { aemet_zone_name: string }) => m.aemet_zone_name.toLowerCase()));
        setUserZoneAlerts(alerts.filter(a => userZones.has((a.area || '').toLowerCase())));
        setZoneStatus('idle');
      } catch (err) {
        console.error('[Zona] No se pudo cargar la zona del usuario:', err);
        if (!cancelled) {
          setUserZoneAlerts([]);
          setZoneStatus('error');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [alerts, user?.postalCode]);

  // Deep-link from push notification: read ?alert=ID or ?tab=alertas
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    // Sin sesión todavía no hay nada que abrir: se procesará al entrar el usuario
    if (!user) return;
    // Hay que esperar a que terminen de cargar las alertas para buscar ?alert=ID.
    // Antes el efecto salía con alerts vacío y los parámetros nunca se procesaban
    // (ni se limpiaba la URL) cuando había 0 alertas o la carga había fallado.
    if (alertsLoading) return;

    const alertId = searchParams.get('alert');
    const tab = searchParams.get('tab');
    if (!alertId && tab !== 'alertas') return;

    if (alertId) {
      const found = alerts.find(a => a.id === alertId);
      setSelectedAlert(found || null);
    }
    setCurrentTab('alertas');
    // Clean URL params so it doesn't re-trigger on refresh
    setSearchParams({}, { replace: true });
  }, [user, alerts, alertsLoading, searchParams, setSearchParams]);

  // Fetch National Prediction when info tab is active
  useEffect(() => {
    if (user && currentTab === 'info' && !prediction && !predictionLoading && !predictionError) {
      void loadPrediction();
    }
  }, [user, currentTab, prediction, predictionLoading, predictionError, loadPrediction]);

  // Load user settings preferences
  useEffect(() => {
    if (user) {
      if (user.preferredSeverities) {
        setPrefSeverities(user.preferredSeverities);
      }
      if (user.preferredEventTypes) {
        setPrefPhenomena(user.preferredEventTypes);
      }
      if (user.postalCode) {
        setPostalCodeInput(user.postalCode);
      }
      
      supabase.auth.getUser().then(({ data }) => {
        if (data.user?.user_metadata?.avatar_url) {
          setAvatarUrl(data.user.user_metadata.avatar_url);
        } else if (data.user?.user_metadata?.picture) {
          setAvatarUrl(data.user.user_metadata.picture);
        }
      });
    }
  }, [user]);

  // Google Login handler
  const handleGoogleLogin = async () => {
    setAuthError(null);
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error && err.message ? err.message : 'Error al iniciar sesión con Google.');
      setLoading(false);
    }
  };

  // Login handler
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!navigator.onLine) {
      setAuthError('Sin conexión a internet. Revisa tu conexión e inténtalo de nuevo.');
      return;
    }
    setLoading(true);
    try {
      const errMsg = await login(email, password);
      if (errMsg) setAuthError(errMsg);
    } catch (err) {
      setAuthError('Error de autenticación. Intente de nuevo.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // "¿Olvidaste tu contraseña?" → enviar email de recuperación
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    if (!navigator.onLine) {
      setForgotState('error');
      setForgotError('Sin conexión a internet. Revisa tu conexión e inténtalo de nuevo.');
      return;
    }
    setForgotState('sending');
    try {
      await resetPassword(forgotEmail.trim());
      setForgotState('sent');
    } catch (err) {
      setForgotState('error');
      setForgotError(err instanceof Error && err.message ? err.message : 'No se pudo enviar el enlace. Inténtalo de nuevo.');
    }
  };

  // Tras abrir el enlace de recuperación: fijar la contraseña nueva
  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (newPassword.length < 6) {
      setAuthError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setAuthError('Las contraseñas no coinciden.');
      return;
    }
    setLoading(true);
    try {
      await updatePassword(newPassword);
      clearRecoveryMode();
      setNewPassword('');
      setNewPasswordConfirm('');
      setPassword('');
      setAuthState('login');
      setAuthError('Contraseña actualizada. Ya puedes iniciar sesión con ella.');
    } catch (err) {
      setAuthError(err instanceof Error && err.message ? err.message : 'No se pudo actualizar la contraseña.');
    } finally {
      setLoading(false);
    }
  };

  // Register handler
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (regPassword !== regConfirmPassword) {
      setAuthError('Las contraseñas no coinciden.');
      return;
    }
    if (!regTerms) {
      setAuthError('Debe aceptar los términos de servicio.');
      return;
    }
    if (!validatePostalCode(regPostalCode)) {
      setAuthError('Introduce un código postal español válido (5 dígitos).');
      return;
    }
    if (!navigator.onLine) {
      setAuthError('Sin conexión a internet. Revisa tu conexión e inténtalo de nuevo.');
      return;
    }

    setLoading(true);
    try {
      await saveUser({
        name: regName,
        email: regEmail,
        phone: '', 
        postalCode: regPostalCode,
        language: 'es',
      }, regPassword);
      setRegSuccess(true);
      setTimeout(() => {
        setAuthState('login');
        setEmail(regEmail);
        setPassword(regPassword);
        setRegSuccess(false);
        setRegName('');
        setRegEmail('');
        setRegPostalCode('');
        setRegPassword('');
        setRegConfirmPassword('');
        setAuthError(null);
      }, 2000);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setAuthError(err.message || 'Error al crear la cuenta.');
      } else {
        setAuthError('Error al crear la cuenta.');
      }
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Toggle user severity preference
  const handleSeverityToggle = (severity: string) => {
    let newSeverities = [...prefSeverities];
    if (newSeverities.includes(severity)) {
      newSeverities = newSeverities.filter(s => s !== severity);
    } else {
      newSeverities.push(severity);
    }
    setPrefSeverities(newSeverities);
  };

  // Toggle user phenomenon preference
  const handlePhenomenonToggle = (phenomenon: string) => {
    let newPhenomena = [...prefPhenomena];
    if (newPhenomena.includes(phenomenon)) {
      newPhenomena = newPhenomena.filter(p => p !== phenomenon);
    } else {
      newPhenomena.push(phenomenon);
    }
    setPrefPhenomena(newPhenomena);
  };

  // Update user postal code in local state
  const handlePostalCodeUpdate = (val: string) => {
    setPostalCodeInput(val);
  };

  // Save all settings to backend
  const handleSaveChanges = async () => {
    if (!user?.id) return;
    setSaveStatus(null);
    if (!navigator.onLine) {
      setSaveStatus({ ok: false, msg: 'Sin conexión a internet. Tus cambios NO se han guardado.' });
      return;
    }
    try {
      await updateUser(user.id, {
        preferredSeverities: prefSeverities,
        preferredEventTypes: prefPhenomena,
        postalCode: postalCodeInput
      });
      await refreshProfile();
      setSaveStatus({ ok: true, msg: 'Tus cambios se han guardado correctamente.' });
    } catch (err) {
      console.error("Error saving settings:", err);
      setSaveStatus({ ok: false, msg: 'Error al guardar los ajustes. Inténtalo de nuevo.' });
    }
  };

  // Filtros reales de alertas según preferencias del usuario (ver src/services/alertFilter.ts)
  const filteredAlerts = useMemo(
    () => filterAlertsByPreferences(alerts, prefSeverities, prefPhenomena),
    [alerts, prefSeverities, prefPhenomena],
  );

  // "Tu zona": ahora filtra la lista de verdad (antes era solo un badge).
  // Sin zona resuelta (CP sin mapear o error de consulta) se desactiva y se
  // siguen mostrando todas las alertas, como hasta ahora.
  const hasZone = userZoneAlerts.length > 0;
  const effectiveZoneOnly = zoneOnly && hasZone;
  const zoneIds = useMemo(() => new Set(userZoneAlerts.map(a => a.id)), [userZoneAlerts]);
  const visibleAlerts = useMemo(
    () => (effectiveZoneOnly ? filteredAlerts.filter(a => zoneIds.has(a.id)) : filteredAlerts),
    [filteredAlerts, effectiveZoneOnly, zoneIds],
  );

  // Badge de la nav inferior: nº de alertas activas (ya con filtros) y color según severidad máxima
  const activeAlertCount = filteredAlerts.length;
  const topSeverity =
    (['red', 'orange', 'yellow', 'green'] as const).find((s) => filteredAlerts.some((a) => a.severity === s)) ?? null;
  // Literales completos: Tailwind solo genera las clases que ve en el fuente
  const severityBadgeClass: Record<string, string> = {
    red: 'bg-[var(--sev-red)]',
    orange: 'bg-[var(--sev-orange)]',
    yellow: 'bg-[var(--sev-yellow)]',
    green: 'bg-[var(--sev-green)]',
  };
  const alertBadgeBg = (topSeverity && severityBadgeClass[topSeverity]) || 'bg-ink-500';

  // Agrupación por zona (primer tramo de `area`), ordenada por severidad máxima
  const groupedAlerts = useMemo(() => {
    const groups = new Map<string, WeatherAlert[]>();
    visibleAlerts.forEach((a) => {
      const key = (a.area || 'Sin zona').split(/[;,/]/)[0].trim() || 'Sin zona';
      const list = groups.get(key);
      if (list) list.push(a);
      else groups.set(key, [a]);
    });
    const maxRank = (list: WeatherAlert[]) =>
      Math.max(...list.map((a) => SEVERITY_RANK[a.severity] ?? 0));
    return [...groups.entries()].sort(
      (a, b) => maxRank(b[1]) - maxRank(a[1]) || a[0].localeCompare(b[0], 'es')
    );
  }, [visibleAlerts]);

  // Filas planas (cabecera de zona + tarjeta) con índice global para el stagger
  type AlertRow =
    | { kind: 'zone'; key: string; zone: string; count: number }
    | { kind: 'alert'; key: string; alert: WeatherAlert; index: number };
  const alertRows: AlertRow[] = useMemo(() => {
    const rows: AlertRow[] = [];
    let idx = 0;
    groupedAlerts.forEach(([zone, list]) => {
      rows.push({ kind: 'zone', key: `zone-${zone}`, zone, count: list.length });
      list.forEach((a) => rows.push({ kind: 'alert', key: a.id, alert: a, index: idx++ }));
    });
    return rows;
  }, [groupedAlerts]);

  // Timing de la alerta en detalle (cuenta atrás, urgencia, "nueva", vigencia)
  const detailTiming = selectedAlert
    ? getAlertTiming(selectedAlert.sent, selectedAlert.expires, now)
    : null;

  // Share an alert
  const shareAlert = async (alert: WeatherAlert) => {
    const severityLabel = alert.severity === 'red' ? 'ROJA' : alert.severity === 'orange' ? 'NARANJA' : 'AMARILLA';
    const text = `⚠️ ALERTA ${severityLabel}: ${alert.event}\n📍 ${alert.area}\n\n${alert.description ? alert.description.substring(0, 200) + '...' : ''}\n\n🔗 Ver en MeteoAlerta: https://alertasmeteo.vercel.app/?alert=${encodeURIComponent(alert.id)}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: `Alerta ${severityLabel}: ${alert.event}`, text });
        return;
      } catch {
        // User cancelled or error, fall through
      }
    }

    // Fallback: show share options modal-style via prompt
    window.prompt('Copia el texto para compartir:', text);
  };

  const shareAlertWhatsApp = (alert: WeatherAlert) => {
    const severityLabel = alert.severity === 'red' ? 'ROJA' : alert.severity === 'orange' ? 'NARANJA' : 'AMARILLA';
    const text = `⚠️ ALERTA ${severityLabel}: ${alert.event}\n📍 ${alert.area}\n\n🔗 Ver: https://alertasmeteo.vercel.app/?alert=${encodeURIComponent(alert.id)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const shareAlertTelegram = (alert: WeatherAlert) => {
    const severityLabel = alert.severity === 'red' ? 'ROJA' : alert.severity === 'orange' ? 'NARANJA' : 'AMARILLA';
    const text = `⚠️ ALERTA ${severityLabel}: ${alert.event}\n📍 ${alert.area}\n\n🔗 Ver: https://alertasmeteo.vercel.app/?alert=${encodeURIComponent(alert.id)}`;
    window.open(`https://t.me/share/url?url=${encodeURIComponent('https://alertasmeteo.vercel.app/?alert=' + alert.id)}&text=${encodeURIComponent(text)}`, '_blank');
  };

  const copyAlertLink = (alert: WeatherAlert) => {
    navigator.clipboard.writeText(`https://alertasmeteo.vercel.app/?alert=${encodeURIComponent(alert.id)}`);
    setCopiedLinkId(alert.id);
    window.setTimeout(() => setCopiedLinkId(null), 2000);
  };



  return (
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
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>wifi_off</span>
          Sin conexión a internet · los datos pueden no estar actualizados
        </div>
      )}

      <AnimatePresence mode="wait">
        {recoveryMode ? (
          /* ======================================================== */
          /* ─────────── SET NEW PASSWORD (recovery link) ─────────── */
          /* ======================================================== */
          <motion.div
            key="recovery"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.4 }}
            className="relative overflow-hidden flex-grow flex flex-col items-center justify-center p-5 bg-canvas"
          >
            <AuthBackdrop />
            <main className="relative z-10 w-full max-w-[440px] flex flex-col gap-6">
              <header className="flex flex-col items-center text-center gap-3">
                <div className="w-20 h-20 rounded-xl bg-surface-2 flex items-center justify-center p-1 overflow-hidden shadow-sm">
                  <img alt="MeteoAlerta España Logo" width={1024} height={1024} className="w-full h-full object-contain" src="/logo.webp" />
                </div>
                <h1 className="text-2xl font-extrabold text-brand-ink tracking-tight">Establece tu nueva contraseña</h1>
                <p className="text-sm text-ink-700 max-w-[320px] mx-auto font-medium">
                  Has abierto un enlace de recuperación. Elige una contraseña nueva para tu cuenta.
                </p>
              </header>

              <section className="bg-surface login-card rounded-xl p-6">
                <form onSubmit={handleRecoverySubmit} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-ink ml-1" htmlFor="new-password">Nueva contraseña</label>
                    <input
                      className="w-full px-4 py-3 bg-canvas border border-line rounded-lg text-sm text-ink focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                      id="new-password"
                      type="password"
                      placeholder="••••••••"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={6}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-ink ml-1" htmlFor="new-password-confirm">Repetir contraseña</label>
                    <input
                      className="w-full px-4 py-3 bg-canvas border border-line rounded-lg text-sm text-ink focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                      id="new-password-confirm"
                      type="password"
                      placeholder="••••••••"
                      value={newPasswordConfirm}
                      onChange={(e) => setNewPasswordConfirm(e.target.value)}
                      required
                      minLength={6}
                    />
                  </div>

                  {authError && (
                    <div role="alert" className="bg-[var(--danger-tint)] border border-[rgb(var(--sev-red-rgb)/0.25)] p-3 rounded-lg flex items-start gap-2 text-[var(--danger-ink)] text-xs font-semibold">
                      <span className="material-symbols-outlined text-sm flex-shrink-0 mt-0.5">error</span>
                      <p>{authError}</p>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 bg-brand text-white font-bold text-sm rounded-lg shadow-sm hover:bg-brand-500 transition-all active:scale-[0.98] flex justify-center items-center gap-2 disabled:opacity-60"
                  >
                    {loading ? (
                      <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      'Guardar contraseña'
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => { clearRecoveryMode(); setAuthError(null); }}
                    className="text-xs text-ink-500 hover:text-ink-700 font-semibold transition-colors bg-transparent border-none p-0 font-inherit cursor-pointer"
                  >
                    Cancelar
                  </button>
                </form>
              </section>
            </main>
          </motion.div>
        ) : initializing ? (
          /* ─────────── SESIÓN RESTAURÁNDOSE (sin parpadeo del login) ─────────── */
          <motion.div
            key="auth-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="flex-grow flex flex-col items-center justify-center gap-4 bg-canvas p-5"
            role="status"
            aria-live="polite"
            aria-label="Cargando tu sesión"
          >
            <img alt="" width={64} height={64} className="w-16 h-16 rounded-xl object-contain opacity-80" src="/logo.webp" />
            <span className="w-6 h-6 border-2 border-line border-t-brand rounded-full animate-spin" />
            <p className="text-xs font-bold text-ink-500">Cargando tu sesión…</p>
          </motion.div>
        ) : !user ? (
          authState === 'login' ? (
            /* ======================================================== */
            /* ─────────────── LOGIN SCREEN (STITCH STYLE) ───────────── */
            /* ======================================================== */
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
                        <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">
                          mail
                        </span>
                        <input
                          className="w-full pl-11 pr-4 py-3 bg-canvas border border-line rounded-lg text-sm text-ink focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                          id="email"
                          type="email"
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
                          onClick={() => {
                            setShowForgot((v) => !v);
                            setAuthError(null);
                            setForgotState('idle');
                            setForgotError(null);
                            if (!forgotEmail && email) setForgotEmail(email);
                          }}
                          className="text-xs text-brand-ink hover:underline font-semibold transition-all bg-transparent border-none p-0 font-inherit cursor-pointer"
                        >
                          ¿Olvidaste tu contraseña?
                        </button>
                      </div>
                      <div className="relative group">
                        <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">
                          lock
                        </span>
                        <input
                          className="w-full pl-11 pr-11 py-3 bg-canvas border border-line rounded-lg text-sm text-ink focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                          id="password"
                          type={showPassword ? 'text' : 'password'}
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                        <button
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-2.5 text-ink-500 hover:text-ink-700 transition-colors"
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          <span className="material-symbols-outlined">
                            {showPassword ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Forgot password panel */}
                    {showForgot && (
                      forgotState === 'sent' ? (
                        <div role="status" className="bg-surface-2 border border-line p-3 rounded-lg flex items-start gap-2 text-ink-700 text-xs font-semibold">
                          <span className="material-symbols-outlined text-sm flex-shrink-0 mt-0.5">mark_email_read</span>
                          <p>
                            Si el correo existe, recibirás un enlace para restablecer tu contraseña. Revisa también la carpeta de spam.
                          </p>
                        </div>
                      ) : (
                        <form onSubmit={handleForgotSubmit} className="flex flex-col gap-2 bg-surface-2 border border-line p-3 rounded-lg">
                          <label className="text-xs font-semibold text-ink" htmlFor="forgot-email">
                            Te enviaremos un enlace de recuperación a tu correo
                          </label>
                          <input
                            className="w-full px-3 py-2.5 bg-canvas border border-line rounded-lg text-sm text-ink focus:outline-none focus:border-brand focus:ring-1 focus:ring-brand transition-all"
                            id="forgot-email"
                            type="email"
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
                              className="flex-1 py-2.5 bg-brand text-white text-xs font-bold rounded-lg hover:bg-brand-500 transition-all active:scale-[0.98] disabled:opacity-60 flex justify-center items-center gap-2"
                            >
                              {forgotState === 'sending' ? (
                                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                              ) : (
                                'Enviar enlace'
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => { setShowForgot(false); setForgotState('idle'); setForgotError(null); }}
                              className="py-2.5 px-3 text-xs font-bold text-ink-500 hover:text-ink-700 transition-colors"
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
                        <span className="material-symbols-outlined text-sm flex-shrink-0 mt-0.5">error</span>
                        <p>{authError}</p>
                      </div>
                    )}

                    {/* Submit Button */}
                    <button
                      className="w-full mt-2 py-3 bg-brand text-white font-bold text-sm rounded-lg shadow-sm hover:bg-brand-500 transition-all active:scale-[0.98] flex justify-center items-center gap-2"
                      type="submit"
                      disabled={loading}
                    >
                      {loading ? (
                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <>
                          <span>Iniciar Sesión</span>
                          <span className="material-symbols-outlined">login</span>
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
                    className="w-full py-3 bg-canvas border border-line rounded-lg text-sm text-ink font-semibold flex items-center justify-center gap-3 hover:bg-surface-2 transition-all active:scale-[0.98] disabled:opacity-50"
                  >
                    <svg height="18" viewBox="0 0 24 24" width="18">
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
                    <button
                      onClick={() => {
                        setAuthState('register');
                        setAuthError(null);
                      }}
                      className="text-brand-ink font-bold hover:underline"
                    >
                      Crear una cuenta nueva
                    </button>
                  </p>
                </section>

                {/* Footer Links */}
                <footer className="mt-4 flex flex-col items-center gap-2">
                  <div className="flex gap-4 flex-wrap justify-center text-xs">
                    <button onClick={() => setShowToSModal(true)} className="text-ink-500 hover:text-ink-700 transition-colors cursor-pointer bg-transparent border-none p-0 font-inherit text-xs">
                      Términos de servicio
                    </button>
                    <button onClick={() => setShowPrivacyModal(true)} className="text-ink-500 hover:text-ink-700 transition-colors cursor-pointer bg-transparent border-none p-0 font-inherit text-xs">
                      Política de privacidad
                    </button>
                    <button onClick={() => setShowSupportModal(true)} className="text-ink-500 hover:text-ink-700 transition-colors cursor-pointer bg-transparent border-none p-0 font-inherit text-xs">
                      Soporte técnico
                    </button>
                    <Link to="/eula" className="text-ink-500 hover:text-ink-700 transition-colors text-xs">
                      EULA
                    </Link>
                  </div>
                  <p className="text-xs text-ink-500 font-medium">
                    © 2026 MeteoAlerta España. Todos los derechos reservados.
                  </p>
                </footer>
              </main>
            </motion.div>
          ) : (
            /* ======================================================== */
            /* ─────────────── REGISTER SCREEN (STITCH STYLE) ────────── */
            /* ======================================================== */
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
                    <span className="material-symbols-outlined !text-[36px]" style={{ fontVariationSettings: "'FILL' 1" }}>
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
                    <div className="flex flex-col items-center justify-center py-8 text-center">
                      <span className="material-symbols-outlined text-green-500 text-5xl animate-bounce">
                        check_circle
                      </span>
                      <h3 className="text-md font-bold text-ink mt-4">¡Cuenta creada con éxito!</h3>
                      <p className="text-xs text-ink-500 mt-1">Redirigiendo a iniciar sesión...</p>
                    </div>
                  ) : (
                    <form onSubmit={handleRegisterSubmit} className="space-y-4">
                      {/* Name */}
                      <div className="space-y-1">
                        <label className="ui-label">
                          Nombre Completo
                        </label>
                        <div className="relative group">
                          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">
                            person
                          </span>
                          <input
                            type="text"
                            required
                            placeholder="Ej: Juan Pérez"
                            value={regName}
                            onChange={(e) => setRegName(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm focus:outline-none focus:border-brand transition-all"
                          />
                        </div>
                      </div>

                      {/* Email */}
                      <div className="space-y-1">
                        <label className="ui-label">
                          Email
                        </label>
                        <div className="relative group">
                          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">
                            mail
                          </span>
                          <input
                            type="email"
                            required
                            placeholder="tu@email.com"
                            value={regEmail}
                            onChange={(e) => setRegEmail(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm focus:outline-none focus:border-brand transition-all"
                          />
                        </div>
                      </div>

                      {/* Postal Code */}
                      <div className="space-y-1">
                        <label className="ui-label">
                          Código Postal
                        </label>
                        <div className="relative group">
                          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">
                            pin_drop
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="postal-code"
                            required
                            maxLength={5}
                            placeholder="Ej: 28001"
                            value={regPostalCode}
                            onChange={(e) => setRegPostalCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                            className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm tracking-widest focus:outline-none focus:border-brand transition-all"
                          />
                        </div>
                        <p className="text-[11px] text-ink-500 leading-snug">
                          Zona donde quieres recibir los avisos de Protección Civil.
                        </p>
                      </div>

                      {/* Password inputs */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="ui-label">
                            Contraseña
                          </label>
                          <div className="relative group">
                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">
                              lock
                            </span>
                            <input
                              type="password"
                              required
                              placeholder="••••••••"
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm focus:outline-none focus:border-brand transition-all"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="ui-label">
                            Confirmar
                          </label>
                          <div className="relative group">
                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-ink-500 group-focus-within:text-brand-ink transition-colors">
                              lock_reset
                            </span>
                            <input
                              type="password"
                              required
                              placeholder="••••••••"
                              value={regConfirmPassword}
                              onChange={(e) => setRegConfirmPassword(e.target.value)}
                              className="w-full pl-10 pr-4 py-2.5 rounded-lg ui-input text-sm focus:outline-none focus:border-brand transition-all"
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
                          <span className="material-symbols-outlined text-sm flex-shrink-0 mt-0.5">error</span>
                          <p>{authError}</p>
                        </div>
                      )}

                      {/* Submit */}
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-brand text-white font-bold text-sm py-3 rounded-xl shadow-sm hover:bg-brand-500 active:scale-[0.98] transition-all flex items-center justify-center gap-2 group"
                      >
                        <span>Crear Cuenta</span>
                        <span className="material-symbols-outlined group-hover:translate-x-1 transition-transform">
                          arrow_forward
                        </span>
                      </button>
                    </form>
                  )}
                </section>

                <div className="text-center">
                  <p className="text-xs text-ink-700">
                    ¿Ya tienes una cuenta?{' '}
                    <button
                      onClick={() => {
                        setAuthState('login');
                        setAuthError(null);
                      }}
                      className="text-brand-ink font-bold hover:underline"
                    >
                      Inicia Sesión
                    </button>
                  </p>
                </div>
              </main>
            </motion.div>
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
              <aside className="hidden md:flex flex-col bg-surface-3 border-r border-line/20 w-16 lg:w-20 py-6 items-center justify-between flex-shrink-0 z-10">
                <nav className="flex flex-col gap-5 items-center w-full">
                  <button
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
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'map' ? 1 : 0}` }}>map</span>
                  </button>

                  <button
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
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'info' ? 1 : 0}` }}>info</span>
                  </button>

                  <button
                    onClick={() => setCurrentTab('alertas')}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all relative ${
                      currentTab === 'alertas'
                        ? 'bg-brand-500 text-white shadow-md'
                        : 'text-ink-700 hover:bg-surface-2 hover:text-ink'
                    }`}
                    title="Detalle de Alertas"
                    aria-label="Detalle de Alertas"
                    aria-current={currentTab === 'alertas' ? 'page' : undefined}
                  >
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'alertas' ? 1 : 0}` }}>notifications_active</span>
                    {filteredAlerts.length > 0 && (
                      <span
                        className={`absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold leading-none text-white flex items-center justify-center ring-2 ring-surface-3 ${alertBadgeBg}`}
                      >
                        {filteredAlerts.length > 9 ? '9+' : filteredAlerts.length}
                      </span>
                    )}
                  </button>

                  <button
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
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'settings' ? 1 : 0}` }}>settings</span>
                  </button>
                </nav>

                <div className="flex flex-col gap-4 items-center">
                  <button
                    onClick={toggleDarkMode}
                    className="w-11 h-11 rounded-xl hover:bg-surface-2 text-ink-700 flex items-center justify-center transition-colors"
                    title={darkMode ? 'Modo claro' : 'Modo oscuro'}
                    aria-label={darkMode ? 'Desactivar modo oscuro' : 'Activar modo oscuro'}
                  >
                    <span className="material-symbols-outlined">{darkMode ? 'light_mode' : 'dark_mode'}</span>
                  </button>
                  <button
                    onClick={async () => {
                      if (confirm('¿Desea cerrar sesión?')) {
                        await logout();
                      }
                    }}
                    className="w-11 h-11 rounded-xl hover:bg-[var(--danger-tint)] text-[var(--danger)] flex items-center justify-center transition-colors"
                    title="Cerrar sesión"
                    aria-label="Cerrar sesión"
                  >
                    <span className="material-symbols-outlined">logout</span>
                  </button>
                </div>
              </aside>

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
                  {currentTab === 'map' && (
                    /* ───────────────── TAB: MAP ───────────────── */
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
                                alerts={filteredAlerts}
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
                                <div className="w-2.5 h-2.5 rounded-full bg-[var(--sev-red)]"></div>
                                <span className="text-[11px] font-extrabold uppercase text-[var(--sev-red)]">EXTREMO</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <div className="w-2.5 h-2.5 rounded-full bg-[var(--sev-orange)]"></div>
                                <span className="text-[11px] font-extrabold uppercase text-[var(--sev-orange)]">IMPORTANTE</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <div className="w-2.5 h-2.5 rounded-full bg-[var(--sev-yellow)]"></div>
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
                                  <span className="material-symbols-outlined text-brand-ink text-3xl">satellite_alt</span>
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
                            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
                              {zoneStatus === 'loading' ? 'hourglass_empty' : 'location_on'}
                            </span>
                            {zoneStatus === 'loading' ? 'Cargando…' : 'Mi zona'}
                          </button>
                        </div>
                        {zoneStatus === 'error' && (
                          <p role="status" className="text-[11px] font-semibold text-[var(--danger-ink)] flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">error</span>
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

                        <div className="flex flex-col gap-3 overflow-y-auto max-h-[350px] md:max-h-[450px] lg:max-h-[600px] pr-1.5 custom-scrollbar">
                          {alertsError && alerts.length > 0 && (
                            <div role="status" className="bg-[var(--sev-yellow-tint)] border border-[rgb(var(--sev-yellow-rgb)/0.4)] text-[var(--sev-yellow-ink)] rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-2">
                              <span className="material-symbols-outlined text-sm">cloud_off</span>
                              Sin conexión · mostrando datos guardados
                            </div>
                          )}
                          {alertsLoading ? (
                            <>
                              {[0, 1, 2].map((i) => (
                                <AlertCardSkeleton key={i} />
                              ))}
                            </>
                          ) : alertsError && alerts.length === 0 ? (
                            <div className="bg-[var(--danger-tint)] border border-[rgb(var(--sev-red-rgb)/0.25)] rounded-xl p-8 text-center text-[var(--danger-ink)]">
                              <span className="material-symbols-outlined text-3xl text-[var(--sev-red)] mb-2">cloud_off</span>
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
                            effectiveZoneOnly ? (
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
                            )
                          ) : (
                            <AnimatePresence mode="popLayout">
                            {alertRows.map((row) => {
                              if (row.kind === 'zone') {
                                return (
                                  <motion.div
                                    key={row.key}
                                    initial={{ opacity: 0, y: -4 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, transition: { duration: 0.12 } }}
                                    className="sticky top-0 z-10 -mx-1 px-1 pt-1 pb-0.5 bg-canvas/95 backdrop-blur-sm flex items-center justify-between gap-2"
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
                              const sevKey = severityCardClass[alert.severity] ? alert.severity : 'unknown';
                              const sevStyle = severityCardClass[sevKey];
                              const badgeText = SEVERITY_LABEL[alert.severity] || SEVERITY_LABEL.unknown;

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
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`Alerta de ${alert.event} en ${alert.area}`}
                                  initial={{ opacity: 0, y: 12 }}
                                  animate={{
                                    opacity: 1,
                                    y: 0,
                                    transition: { duration: 0.3, delay: Math.min(idx * 0.05, 0.4) },
                                  }}
                                  exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.18 } }}
                                  whileTap={{ scale: 0.98 }}
                                  onClick={() => {
                                    setSelectedAlert(alert);
                                    setCurrentTab('alertas');
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setSelectedAlert(alert);
                                      setCurrentTab('alertas');
                                    }
                                  }}
                                  className="bg-surface rounded-xl shadow-sm border border-line/30 flex flex-shrink-0 min-h-[120px] overflow-hidden hover:shadow-md transition-shadow duration-200 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                                >
                                  <div className={`active-alert-indicator ${sevStyle.bar} ${timing.urgent ? 'urgent-bar-pulse' : ''}`}></div>
                                  {/* Aro de severidad al hacer hover */}
                                  <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 border-2 opacity-0 group-hover:opacity-90 transition-opacity"
                                    style={{ borderColor: `var(--sev-${sevKey})` }}
                                  />
                                  <div className="p-4 flex-grow flex flex-col justify-between">
                                    <div>
                                      <div className="flex justify-between items-start mb-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold tracking-wider ${sevStyle.chip}`}>
                                            {badgeText}
                                          </span>
                                          {timing.isNew && <NuevaBadge />}
                                        </div>
                                        <span className={`material-symbols-outlined ${sevStyle.icon} group-hover:scale-110 transition-transform`}>
                                          {iconName}
                                        </span>
                                      </div>
                                      <h3 className="text-sm font-bold text-ink line-clamp-1 mb-1 leading-snug">
                                        {alert.event}
                                      </h3>
                                      <p className="text-xs font-semibold text-ink-700 line-clamp-2">
                                        {alert.area}
                                      </p>
                                    </div>
                                    <div>
                                      <div className="flex items-center justify-between gap-1.5 text-ink-700 mt-3 border-t border-line/10 pt-2 text-[11px] font-semibold">
                                        <span className="flex items-center gap-1.5 min-w-0">
                                          <span className="material-symbols-outlined text-[14px]">schedule</span>
                                          <span className="truncate">
                                            <Countdown timing={timing} />
                                          </span>
                                        </span>
                                        <button
                                          type="button"
                                          aria-expanded={isExpanded}
                                          aria-label={isExpanded ? 'Ocultar descripción de la alerta' : 'Ver descripción de la alerta'}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setExpandedCardId(isExpanded ? null : alert.id);
                                          }}
                                          onKeyDown={(e) => e.stopPropagation()}
                                          className="flex-shrink-0 flex items-center justify-center w-6 h-6 rounded-md text-brand-ink hover:bg-brand-100/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                        >
                                          <span
                                            className="material-symbols-outlined text-[16px] transition-transform duration-200"
                                            style={{ transform: isExpanded ? 'rotate(180deg)' : 'none' }}
                                          >
                                            expand_more
                                          </span>
                                        </button>
                                      </div>

                                      {/* C1 — Acordeón in-situ con la descripción */}
                                      <AnimatePresence initial={false}>
                                        {isExpanded && (
                                          <motion.div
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
                            })}
                            </AnimatePresence>
                          )}
                        </div>
                      </aside>
                    </motion.div>
                  )}

                  {currentTab === 'info' && (
                    /* ─────────────── TAB: INFO (INFORMACIÓN Y SOPORTE) ─────────────── */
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
                          <span className="material-symbols-outlined text-brand-ink">distance</span>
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
                                  <span className="material-symbols-outlined text-brand-ink text-4xl" style={{ fontVariationSettings: "'FILL' 1" }}>cloud_sync</span>
                                </div>
                                <p className="text-xs text-ink-700 leading-relaxed max-w-xl line-clamp-3">
                                  {prediction.generalPrediction || 'Cielos mayormente despejados con algunos intervalos de nubosidad en el tercio norte peninsular.'}
                                </p>
                                <div className="flex flex-wrap gap-2 pt-2">
                                  <span className="flex items-center gap-1 text-[11px] font-bold bg-[#d7e2ff] text-[#001a40] px-3 py-1 rounded-full">
                                    <span className="material-symbols-outlined text-xs">device_thermostat</span> Termómetro Estable
                                  </span>
                                  <span className="flex items-center gap-1 text-[11px] font-bold bg-surface-2 text-ink-700 px-3 py-1 rounded-full">
                                    <span className="material-symbols-outlined text-xs">air</span> Viento Moderado
                                  </span>
                                </div>
                              </div>
                            ) : predictionError ? (
                              <div className="flex flex-col items-center justify-center h-full text-ink-500 gap-2">
                                <span className="material-symbols-outlined text-3xl text-[var(--danger-ink)]">cloud_off</span>
                                <p className="text-xs font-semibold text-center">No se pudo cargar la predicción de AEMET.</p>
                                <button
                                  onClick={() => void loadPrediction()}
                                  className="text-xs font-bold text-brand-ink hover:underline flex items-center gap-1 bg-transparent border-none p-0 font-inherit cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-sm">refresh</span>
                                  Reintentar
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center justify-center h-full text-ink-500">
                                <div className="w-6 h-6 border-2 border-brand/30 border-t-brand rounded-full animate-spin mb-2" />
                                <p className="text-xs font-semibold">Cargando datos oficiales AEMET...</p>
                              </div>
                            )}
                            <div className="absolute right-[-10%] bottom-[-10%] opacity-5 pointer-events-none">
                              <span className="material-symbols-outlined text-[200px]">map</span>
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
                              onClick={() => {
                                if (filteredAlerts.length === 1) {
                                  setSelectedAlert(filteredAlerts[0]);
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
                              <span className="material-symbols-outlined text-xs">arrow_forward</span>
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
                              <span className="material-symbols-outlined text-brand-ink" style={{ fontVariationSettings: "'FILL' 1" }}>verified_user</span>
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
                                <span className="material-symbols-outlined text-green-600 text-sm mt-0.5">check_circle</span>
                                <span>Actualización continua cada 10 minutos.</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <span className="material-symbols-outlined text-green-600 text-sm mt-0.5">check_circle</span>
                                <span>Avisos de riesgo clasificados según AEMET.</span>
                              </li>
                              <li className="flex items-start gap-2">
                                <span className="material-symbols-outlined text-green-600 text-sm mt-0.5">check_circle</span>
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
                            <span className="material-symbols-outlined text-brand-ink">mail</span>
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
                                className="w-full bg-canvas border border-line rounded-lg px-4 py-2.5 text-xs text-ink focus:outline-none focus:border-brand transition-all"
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
                                className="w-full bg-canvas border border-line rounded-lg px-4 py-2.5 text-xs text-ink focus:outline-none focus:border-brand transition-all"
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
                                className="w-full bg-canvas border border-line rounded-lg px-4 py-2.5 text-xs text-ink focus:outline-none focus:border-brand transition-all"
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
                            >
                              {infoSupport.sending ? 'Enviando...' : 'Enviar Mensaje'}
                            </button>
                          </form>
                        </div>

                        {/* Social Channels */}
                        <div className="md:col-span-2 space-y-4">
                          <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-brand-ink">share</span>
                            <h3 className="font-bold text-base text-ink">Canales Oficiales</h3>
                          </div>
                          <div className="space-y-3">
                            <a
                              href="https://twitter.com/AlertasMeteoES"
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center justify-between p-4 bg-surface border border-line/30 rounded-2xl hover:bg-canvas transition-all shadow-sm group"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-[#1DA1F2]/10 flex items-center justify-center text-[#1DA1F2]">
                                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                                  </svg>
                                </div>
                                <div>
                                  <p className="font-bold text-xs text-ink">X (Twitter)</p>
                                  <p className="text-[11px] text-ink-500 font-semibold">@AlertasMeteoES</p>
                                </div>
                              </div>
                              <span className="material-symbols-outlined text-ink-500 text-sm group-hover:text-brand-ink">open_in_new</span>
                            </a>
                            
                            <a
                              href="https://t.me/alertasMeteoBot"
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center justify-between p-4 bg-surface border border-line/30 rounded-2xl hover:bg-canvas transition-all shadow-sm group"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-[#0088cc]/10 flex items-center justify-center text-[#0088cc] dark:text-sky-300">
                                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.27-.02-.12.02-1.96 1.25-5.54 3.69-.52.36-1 .53-1.42.52-.47-.01-1.37-.26-2.03-.48-.82-.27-1.47-.42-1.42-.88.03-.24.35-.49.97-.75 3.81-1.65 6.35-2.75 7.61-3.3 3.61-1.56 4.36-1.83 4.85-1.84.11 0 .35.03.5.16.13.12.17.28.18.39.01.07.01.14 0 .2z" />
                                  </svg>
                                </div>
                                <div>
                                  <p className="font-bold text-xs text-ink">Telegram</p>
                                  <p className="text-[11px] text-ink-500 font-semibold">@alertasMeteoBot</p>
                                </div>
                              </div>
                              <span className="material-symbols-outlined text-ink-500 text-sm group-hover:text-brand-ink">open_in_new</span>
                            </a>
                          </div>
                        </div>
                      </section>
                    </motion.div>
                  )}

                  {currentTab === 'alertas' && (
                    /* ─────────────── TAB: ALERTAS (DETALLE DE ALERTA) ─────────────── */
                    <motion.div
                      key="tab-alertas"
                      initial={{ opacity: 0, y: 8, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.99, transition: { duration: 0.15 } }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-6 max-w-4xl mx-auto"
                    >
                      <div className="flex justify-between items-center mb-4">
                        <button
                          onClick={() => setCurrentTab('map')}
                          className="flex items-center gap-1.5 text-brand-ink font-bold text-xs hover:underline transition-all bg-surface px-3 py-1.5 rounded-lg border border-line/30 shadow-sm"
                        >
                          <span className="material-symbols-outlined text-sm">arrow_back</span>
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
                            <div className={`pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-2xl ${selectedAlert.event?.toLowerCase().includes('tormenta') ? 'lightning-flash' : ''}`}>
                              {/* Rain Effect */}
                              {(selectedAlert.event?.toLowerCase().includes('lluvia') || selectedAlert.event?.toLowerCase().includes('tormenta')) && (
                                Array.from({ length: 30 }).map((_, i) => (
                                  <div key={`rain-${i}`} className="raindrop" style={{
                                    left: `${Math.random() * 100}%`,
                                    animationDuration: `${0.4 + Math.random() * 0.5}s`,
                                    animationDelay: `${Math.random() * 2}s`,
                                    opacity: 0.2 + Math.random() * 0.4
                                  }} />
                                ))
                              )}
                              {/* Snow Effect */}
                              {(selectedAlert.event?.toLowerCase().includes('nieve') || selectedAlert.event?.toLowerCase().includes('nevad')) && (
                                Array.from({ length: 40 }).map((_, i) => (
                                  <div key={`snow-${i}`} className="snowdrop" style={{
                                    left: `${Math.random() * 100}%`,
                                    animationDuration: `${2 + Math.random() * 3}s`,
                                    animationDelay: `${Math.random() * 5}s`,
                                    width: `${3 + Math.random() * 3}px`,
                                    height: `${3 + Math.random() * 3}px`,
                                    opacity: 0.4 + Math.random() * 0.6
                                  }} />
                                ))
                              )}
                              {/* Wind Effect */}
                              {(selectedAlert.event?.toLowerCase().includes('viento') || selectedAlert.event?.toLowerCase().includes('costero') || selectedAlert.event?.toLowerCase().includes('galerna')) && (
                                Array.from({ length: 15 }).map((_, i) => (
                                  <div key={`wind-${i}`} className="windline" style={{
                                    top: `${Math.random() * 100}%`,
                                    animationDuration: `${0.5 + Math.random() * 1.5}s`,
                                    animationDelay: `${Math.random() * 3}s`,
                                    width: `${40 + Math.random() * 80}px`,
                                    opacity: 0.3 + Math.random() * 0.5
                                  }} />
                                ))
                              )}
                            </div>
                            
                            <div className="relative z-10 px-5 py-3 flex flex-wrap justify-between items-center gap-2 border-b border-line/10 bg-surface-3/70">
                              <div className="flex items-center gap-2">
                                <span className="w-3.5 h-3.5 rounded-full animate-ping"
                                  style={{
                                    backgroundColor: `var(--sev-${selectedAlert.severity === 'red' || selectedAlert.severity === 'orange' ? selectedAlert.severity : 'yellow'})`
                                  }}
                                />
                                <span className="text-[11px] font-bold uppercase tracking-widest"
                                  style={{
                                    color: selectedAlert.severity === 'red'
                                      ? 'var(--sev-red)'
                                      : selectedAlert.severity === 'orange'
                                        ? 'var(--sev-orange)'
                                        : 'var(--sev-yellow-deep)'
                                  }}
                                >
                                  Aviso Nivel {selectedAlert.severity === 'red' ? 'Rojo' : selectedAlert.severity === 'orange' ? 'Naranja' : 'Amarillo'}
                                </span>
                                {detailTiming?.isNew && <NuevaBadge />}
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1.5 bg-surface px-3 py-1 rounded-lg border border-line/20 text-[11px] font-semibold text-ink-700">
                                  <span className="material-symbols-outlined text-xs">schedule</span>
                                  <span className="hidden sm:inline tabular-nums">Expira: {new Date(selectedAlert.expires).toLocaleDateString('es-ES')} • {new Date(selectedAlert.expires).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
                                  <span className="sm:hidden tabular-nums">{new Date(selectedAlert.expires).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
                                </div>
                                <button
                                  onClick={() => shareAlert(selectedAlert)}
                                  className="flex items-center gap-1 bg-brand text-white px-3 py-1 rounded-lg text-[11px] font-bold hover:bg-brand-500 transition-all"
                                  title="Compartir alerta"
                                >
                                  <span className="material-symbols-outlined text-xs">share</span>
                                  <span className="hidden sm:inline">Compartir</span>
                                </button>
                              </div>
                            </div>
                            <div className="relative z-10 p-6 space-y-4">
                              <div>
                                <h3 className="text-xl font-extrabold text-ink leading-tight">{selectedAlert.event}</h3>
                                <div className="flex items-center gap-1.5 text-brand-ink font-bold mt-1.5">
                                  <span className="material-symbols-outlined text-xs">location_on</span>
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
                                  <span className={`material-symbols-outlined text-lg ${detailTiming.urgent ? 'text-[var(--sev-red)]' : 'text-brand-ink'}`}>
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
                                    {selectedAlert.severity === 'red' ? 'Rojo' : selectedAlert.severity === 'orange' ? 'Naranja' : 'Amarillo'}
                                  </p>
                                </div>
                                <div className="bg-canvas/80 backdrop-blur-[2px] p-4 rounded-xl border border-line/30">
                                  <p className="text-[11px] font-bold uppercase text-ink-500 tracking-wider mb-1">Fenómeno</p>
                                  <p className="text-lg font-extrabold text-brand-ink capitalize">{selectedAlert.event || 'Meteorológico'}</p>
                                </div>
                              </div>
                              {/* Share buttons row */}
                              <div className="flex flex-wrap gap-2 pt-1">
                                <button
                                  onClick={() => shareAlert(selectedAlert)}
                                  className="flex items-center gap-1.5 bg-canvas border border-line/40 px-3 py-2 rounded-lg text-xs font-bold text-ink-700 hover:bg-surface-2 hover:border-brand/40 transition-all"
                                >
                                  <span className="material-symbols-outlined text-sm text-brand-ink">ios_share</span>
                                  Compartir
                                </button>
                                <button
                                  onClick={() => shareAlertWhatsApp(selectedAlert)}
                                  className="flex items-center gap-1.5 bg-[#25d366]/10 border border-[#25d366]/30 px-3 py-2 rounded-lg text-xs font-bold text-[#128c7e] dark:text-green-400 hover:bg-[#25d366]/20 transition-all"
                                >
                                  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                                  </svg>
                                  WhatsApp
                                </button>
                                <button
                                  onClick={() => shareAlertTelegram(selectedAlert)}
                                  className="flex items-center gap-1.5 bg-[#0088cc]/10 border border-[#0088cc]/30 px-3 py-2 rounded-lg text-xs font-bold text-[#0088cc] dark:text-sky-300 hover:bg-[#0088cc]/20 transition-all"
                                >
                                  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.27-.02-.12.02-1.96 1.25-5.54 3.69-.52.36-1 .53-1.42.52-.47-.01-1.37-.26-2.03-.48-.82-.27-1.47-.42-1.42-.88.03-.24.35-.49.97-.75 3.81-1.65 6.35-2.75 7.61-3.3 3.61-1.56 4.36-1.83 4.85-1.84.11 0 .35.03.5.16.13.12.17.28.18.39.01.07.01.14 0 .2z"/>
                                  </svg>
                                  Telegram
                                </button>
                                <button
                                  onClick={() => copyAlertLink(selectedAlert)}
                                  className="flex items-center gap-1.5 bg-canvas border border-line/40 px-3 py-2 rounded-lg text-xs font-bold text-ink-700 hover:bg-surface-2 hover:border-brand/40 transition-all"
                                >
                                  <span className="material-symbols-outlined text-sm text-brand-ink">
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
                              <span className="material-symbols-outlined text-brand-ink">monitoring</span>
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
                              <span className="material-symbols-outlined text-[#acc7ff]">safety_check</span>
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
                                    <span className="material-symbols-outlined">emergency</span>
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
                                    <span className="material-symbols-outlined">medical_services</span>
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
                              style={{ fontVariationSettings: "'FILL' 1" }}
                            >
                              warning
                            </span>
                          </div>
                          <div>
                            <h3 className="font-bold text-base text-ink">Selecciona una alerta para ver sus detalles</h3>
                            <p className="text-xs text-ink-500 mt-1">
                              {visibleAlerts.length > 0
                                ? 'Pulsa cualquiera de las alertas activas listadas abajo, o bien cualquier alerta en el mapa.'
                                : 'Puedes pulsar sobre cualquier alerta en el mapa o en la lista de avisos del mapa para ver sus detalles específicos.'}
                            </p>
                          </div>
                          {visibleAlerts.length > 0 && (
                            <div className="max-w-md mx-auto space-y-3">
                              <p className="text-[11px] font-bold uppercase text-ink-500 tracking-wider text-left border-b pb-1.5">Alertas activas ({visibleAlerts.length})</p>
                              <div className="flex flex-col gap-2 max-h-[280px] overflow-y-auto pr-1">
                                {visibleAlerts.map((a) => (
                                  <button
                                    key={a.id}
                                    onClick={() => setSelectedAlert(a)}
                                    className="w-full text-left p-3 rounded-lg border border-line/30 hover:bg-canvas flex items-center justify-between gap-2 text-xs transition-all"
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <span
                                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                        style={{ backgroundColor: `var(--sev-${a.severity})` }}
                                      />
                                      <span className="font-semibold text-ink line-clamp-1">{a.event} ({a.area})</span>
                                      {userZoneAlerts.some(z => z.id === a.id) && (
                                        <span className="text-xs font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-[#d7e2ff] text-[#003f87] flex-shrink-0">Tu zona</span>
                                      )}
                                    </span>
                                    <span className="material-symbols-outlined text-brand-ink text-sm">chevron_right</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
                  )}

                  {currentTab === 'settings' && (
                    /* ─────────────── TAB: SETTINGS ─────────────── */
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
                                <img src={avatarUrl} alt="User Avatar" className="w-full h-full object-cover" />
                              ) : (
                                <span className="material-symbols-outlined text-brand-ink text-[40px]">account_circle</span>
                              )}
                            </div>
                            <div className="absolute bottom-0 right-0 bg-brand text-white p-1 rounded-full border-2 border-white">
                              <span className="material-symbols-outlined text-[16px]">edit</span>
                            </div>
                          </div>
                          <div className="text-center md:text-left flex-1">
                            <h2 className="text-xl font-bold text-ink">{user?.name || 'Carlos Rodríguez'}</h2>
                            <p className="text-base text-ink-700">Suscripción Premium • {user?.email || 'carlos@meteoalerta.es'}</p>
                            <div className="mt-2 flex items-center justify-center md:justify-start gap-2">
                              <span className="text-xs font-bold text-ink-700">CP:</span>
                              <input 
                                type="text" 
                                placeholder="28001" 
                                value={postalCodeInput}
                                onChange={(e) => handlePostalCodeUpdate(e.target.value)}
                                className="w-24 px-2 py-1 text-sm rounded border border-line bg-surface focus:ring-brand focus:border-brand outline-none" 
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
                                  <span className="material-symbols-outlined">install_mobile</span>
                                  Instalar Aplicación
                                </h3>
                              </div>
                              <div className="p-6 space-y-4">
                                <p className="text-sm text-ink-700">
                                  Instala MeteoAlerta en tu dispositivo para acceder más rápido, recibir notificaciones y usarla sin conexión.
                                </p>

                                {/* Android / Chrome / Edge — un solo clic */}
                                {installState === 'installable' && (
                                  <button
                                    id="install-app-btn"
                                    onClick={installApp}
                                    className="w-full flex items-center justify-center gap-3 ui-btn-primary active:scale-95 text-white font-bold py-3 px-6 rounded-xl shadow-md transition-all duration-200"
                                  >
                                    <span className="material-symbols-outlined text-[22px]">download</span>
                                    Instalar ahora
                                  </button>
                                )}

                                {/* iOS — instrucciones manuales */}
                                {installState === 'ios' && (
                                  <div className="bg-brand-100/40 border border-brand/20 rounded-xl p-4 space-y-3">
                                    <p className="text-sm font-bold text-brand-ink flex items-center gap-2">
                                      <span className="material-symbols-outlined text-[18px]">info</span>
                                      Cómo instalar en iPhone / iPad:
                                    </p>
                                    <ol className="text-sm text-ink-700 space-y-2 list-none">
                                      <li className="flex items-start gap-2">
                                        <span className="bg-brand text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">1</span>
                                        Abre esta página en <strong>Safari</strong>
                                      </li>
                                      <li className="flex items-start gap-2">
                                        <span className="bg-brand text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">2</span>
                                        Pulsa el botón <strong>Compartir</strong> <span className="material-symbols-outlined text-[16px] align-middle">ios_share</span>
                                      </li>
                                      <li className="flex items-start gap-2">
                                        <span className="bg-brand text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">3</span>
                                        Selecciona <strong>"Añadir a pantalla de inicio"</strong>
                                      </li>
                                    </ol>
                                  </div>
                                )}

                                {/* Navegador no compatible */}
                                {installState === 'unsupported' && !isIOS && (
                                  <p className="text-xs text-ink-500 flex items-center gap-1">
                                    <span className="material-symbols-outlined text-[16px]">info</span>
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
                                <span className="material-symbols-outlined">notifications</span>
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
                                  <span className="material-symbols-outlined text-sm mt-0.5">error</span>
                                  {pushError}
                                </p>
                              )}
                              <div className={`flex items-center justify-between p-4 rounded-lg border ${
                                pushStatus === 'subscribed'
                                  ? 'bg-brand-100/40 border-brand/20'
                                  : 'bg-surface-2/30 border-line/30'
                              }`}>
                                <div className="flex items-center gap-3">
                                  <span className={`w-4 h-4 rounded-full flex-shrink-0 ${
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
                                      pushStatus === 'subscribed' ? 'text-brand-ink/70' : 'text-ink-700'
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
                                    <label className={`block overflow-hidden h-6 rounded-full cursor-pointer ${pushStatus === 'subscribed' ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="push-toggle"></label>
                                  </div>
                                )}
                              </div>
                              {pushStatus === 'subscribed' && (
                                <p className="text-[11px] text-ink-500 flex items-center gap-1">
                                  <span className="material-symbols-outlined text-[14px] text-[var(--sev-green)]">check_circle</span>
                                  Este dispositivo está registrado para recibir notificaciones push de MeteoAlerta.
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="bg-surface rounded-xl shadow-sm overflow-hidden border border-line/30">
                            <div className="bg-surface-2 px-6 py-4 border-b border-line/30">
                              <h3 className="text-xl font-semibold text-brand-ink flex items-center gap-2">
                                <span className="material-symbols-outlined">notifications_active</span>
                                Umbrales de Notificación
                              </h3>
                            </div>
                            <div className="p-6 space-y-4">
                              <p className="text-base text-ink-700 mb-4">Selecciona el nivel mínimo de riesgo para recibir alertas en tu dispositivo.</p>
                              <div className="space-y-3">
                                <div className="flex items-center justify-between p-4 bg-[var(--sev-red-tint)] rounded-lg border border-[rgb(var(--sev-red-rgb)/0.25)]">
                                  <div className="flex items-center gap-3">
                                    <span className="w-4 h-4 rounded-full bg-[var(--sev-red)]"></span>
                                    <div>
                                      <span className="font-bold text-[var(--sev-red-ink)] block">Nivel Rojo</span>
                                      <span className="text-xs text-[var(--sev-red-ink)] opacity-75 italic">Riesgo Extremo</span>
                                    </div>
                                  </div>
                                  <div className="relative inline-block w-12 align-middle select-none transition duration-200 ease-in">
                                    <input 
                                      checked={prefSeverities.includes('red')}
                                      onChange={() => handleSeverityToggle('red')}
                                      className={`absolute block w-6 h-6 rounded-full bg-surface border-4 appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${prefSeverities.includes('red') ? 'right-0 border-brand' : 'left-0 border-ink-500'}`} 
                                      id="toggle-red" 
                                      type="checkbox" 
                                    />
                                    <label className={`block overflow-hidden h-6 rounded-full cursor-pointer ${prefSeverities.includes('red') ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="toggle-red"></label>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between p-4 bg-[var(--sev-orange-tint)] rounded-lg border border-[rgb(var(--sev-orange-rgb)/0.25)]">
                                  <div className="flex items-center gap-3">
                                    <span className="w-4 h-4 rounded-full bg-[var(--sev-orange)]"></span>
                                    <div>
                                      <span className="font-bold text-[var(--sev-orange-ink)] block">Nivel Naranja</span>
                                      <span className="text-xs text-[var(--sev-orange-ink)] opacity-75 italic">Riesgo Importante</span>
                                    </div>
                                  </div>
                                  <div className="relative inline-block w-12 align-middle select-none transition duration-200 ease-in">
                                    <input 
                                      checked={prefSeverities.includes('orange')}
                                      onChange={() => handleSeverityToggle('orange')}
                                      className={`absolute block w-6 h-6 rounded-full bg-surface border-4 appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${prefSeverities.includes('orange') ? 'right-0 border-brand' : 'left-0 border-ink-500'}`} 
                                      id="toggle-orange" 
                                      type="checkbox" 
                                    />
                                    <label className={`block overflow-hidden h-6 rounded-full cursor-pointer ${prefSeverities.includes('orange') ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="toggle-orange"></label>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between p-4 bg-[var(--sev-yellow-tint)] rounded-lg border border-[rgb(var(--sev-yellow-rgb)/0.3)]">
                                  <div className="flex items-center gap-3">
                                    <span className="w-4 h-4 rounded-full bg-[var(--sev-yellow)]"></span>
                                    <div>
                                      <span className="font-bold text-[var(--sev-yellow-ink)] block">Nivel Amarillo</span>
                                      <span className="text-xs text-[var(--sev-yellow-ink)] opacity-75 italic">Riesgo Moderado</span>
                                    </div>
                                  </div>
                                  <div className="relative inline-block w-12 align-middle select-none transition duration-200 ease-in">
                                    <input 
                                      checked={prefSeverities.includes('yellow')}
                                      onChange={() => handleSeverityToggle('yellow')}
                                      className={`absolute block w-6 h-6 rounded-full bg-surface border-4 appearance-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-canvas ${prefSeverities.includes('yellow') ? 'right-0 border-brand' : 'left-0 border-ink-500'}`} 
                                      id="toggle-yellow" 
                                      type="checkbox" 
                                    />
                                    <label className={`block overflow-hidden h-6 rounded-full cursor-pointer ${prefSeverities.includes('yellow') ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="toggle-yellow"></label>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="bg-surface p-6 rounded-xl shadow-sm border border-line/30">
                            <h4 className="font-bold text-brand-ink mb-4 flex items-center gap-2">
                              <span className="material-symbols-outlined">storm</span>
                              Fenómenos Meteorológicos
                            </h4>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                              {['viento', 'lluvia', 'tormentas', 'nieve', 'temperaturas', 'costeros', 'polvo en suspensión', 'galernas', 'rissagas', 'aludes', 'visibilidad'].map(p => (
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
                              <p role="status" className={`text-xs font-semibold ${saveStatus.ok ? 'text-emerald-600' : 'text-[var(--danger-ink)]'}`}>
                                {saveStatus.msg}
                              </p>
                            )}
                            <button onClick={handleSaveChanges} className="bg-brand text-white px-6 py-2 rounded-full font-bold text-xs hover:opacity-90 transition-all active:scale-95 shadow-md flex items-center gap-2">
                              <span className="material-symbols-outlined text-[18px]">save</span>
                              Guardar Cambios
                            </button>
                          </div>
                        </div>

                        <aside className="lg:col-span-4 space-y-6">
                          <div className="bg-surface-2 p-6 rounded-xl shadow-sm space-y-4">
                            <h3 className="text-xl font-semibold text-ink-700 border-b border-line/30 pb-2">Información</h3>
                            <ul className="space-y-4">
                              <li onClick={() => setCurrentTab('info')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCurrentTab('info'); } }} role="button" tabIndex={0} className="flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                <div className="flex items-center gap-3">
                                  <span className="material-symbols-outlined text-brand-ink">online_prediction</span>
                                  <span className="text-base text-ink">Predicción Nacional</span>
                                </div>
                                <span className="material-symbols-outlined text-icon group-hover:text-brand-ink">chevron_right</span>
                              </li>
                              <li onClick={() => setCurrentTab('info')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCurrentTab('info'); } }} role="button" tabIndex={0} className="flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                <div className="flex items-center gap-3">
                                  <span className="material-symbols-outlined text-brand-ink">info_i</span>
                                  <span className="text-base text-ink">Qué hacemos</span>
                                </div>
                                <span className="material-symbols-outlined text-icon group-hover:text-brand-ink">chevron_right</span>
                              </li>
                              <li className="flex items-center justify-between group">
                                <div className="flex items-center gap-3">
                                  <span className="material-symbols-outlined text-brand-ink">{darkMode ? 'light_mode' : 'dark_mode'}</span>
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
                                  <label className={`block overflow-hidden h-6 rounded-full cursor-pointer ${darkMode ? 'bg-brand-500' : 'bg-surface-2'}`} htmlFor="toggle-dark"></label>
                                </div>
                              </li>
                              <li className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                  <span className="material-symbols-outlined text-brand-ink">info</span>
                                  <span className="text-base text-ink">Versión de la App</span>
                                </div>
                                <span className="text-ink-700 font-bold">3.0.6</span>
                              </li>
                              <li onClick={() => setShowSupportModal(true)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowSupportModal(true); } }} role="button" tabIndex={0} className="flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                <div className="flex items-center gap-3">
                                  <span className="material-symbols-outlined text-brand-ink">contact_support</span>
                                  <span className="text-base text-ink">Contacto y Soporte</span>
                                </div>
                                <span className="material-symbols-outlined text-icon group-hover:text-brand-ink">chevron_right</span>
                              </li>
                              <li onClick={() => setShowPrivacyModal(true)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowPrivacyModal(true); } }} role="button" tabIndex={0} className="flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                <div className="flex items-center gap-3">
                                  <span className="material-symbols-outlined text-brand-ink">security</span>
                                  <span className="text-base text-ink">Privacidad</span>
                                </div>
                                <span className="material-symbols-outlined text-icon group-hover:text-brand-ink">chevron_right</span>
                              </li>
                              <li>
                                <Link
                                  to="/unsubscribe"
                                  className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sev-red)] focus-visible:ring-inset"
                                >
                                  <span className="material-symbols-outlined text-[var(--danger-ink)]">person_remove</span>
                                  <span className="text-base text-[var(--danger-ink)] font-semibold">Darse de baja / Eliminar cuenta</span>
                                  <span className="material-symbols-outlined text-[var(--danger-ink)] ml-auto">chevron_right</span>
                                </Link>
                                <p className="text-[11px] text-ink-500 mt-1 pl-8">Acción irreversible: eliminarás tu cuenta y todos tus datos.</p>
                              </li>
                              <li onClick={() => setCurrentTab('info')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCurrentTab('info'); } }} role="button" tabIndex={0} className="flex items-center justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset rounded-lg">
                                <div className="flex items-center gap-3">
                                  <span className="material-symbols-outlined text-brand-ink">help</span>
                                  <span className="text-base text-ink">Centro de Ayuda</span>
                                </div>
                                <span className="material-symbols-outlined text-icon group-hover:text-brand-ink">chevron_right</span>
                              </li>
                            </ul>
                          </div>
                          <div className="bg-brand text-white p-6 rounded-xl shadow-lg relative overflow-hidden">
                            <div className="relative z-10">
                              <h4 className="font-bold text-lg mb-2 text-white">Canal Oficial</h4>
                              <p className="text-sm text-[#bbd0ff] opacity-90 leading-relaxed">
                                MeteoAlerta utiliza datos en tiempo real de AEMET y Protección Civil. En caso de emergencia, siga siempre las instrucciones de las autoridades locales.
                              </p>
                            </div>
                            <div className="absolute top-0 right-0 -mr-8 -mt-8 w-32 h-32 bg-brand-500/20 rounded-full blur-2xl"></div>
                            <div className="absolute bottom-0 left-0 -ml-4 -mb-4 w-24 h-24 bg-[#acc7ff]/10 rounded-full blur-xl"></div>
                          </div>
                          <button
                            onClick={async () => {
                              if (confirm('¿Desea cerrar sesión?')) {
                                await logout();
                              }
                            }}
                            className="w-full py-4 rounded-xl bg-[var(--danger-tint)] text-[var(--danger-ink)] font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-all active:scale-95"
                          >
                            <span className="material-symbols-outlined">logout</span>
                            Cerrar Sesión
                          </button>
                        </aside>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                </div>
              </main>

              {/* ── BOTTOM MOBILE NAVIGATION BAR ── */}
              <nav className="fixed bottom-0 left-0 w-full z-50 flex justify-around items-center h-[calc(4rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] bg-surface border-t border-line/30 shadow-lg md:hidden">
                <button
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
                  <span className="relative material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'map' ? 1 : 0}` }}>map</span>
                  <span className="relative text-[11px] font-bold mt-0.5">Mapa</span>
                </button>

                <button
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
                  <span className="relative material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'info' ? 1 : 0}` }}>info</span>
                  <span className="relative text-[11px] font-bold mt-0.5">Info</span>
                </button>

                <button
                  onClick={() => setCurrentTab('alertas')}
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
                    <span className="material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'alertas' ? 1 : 0}` }}>notifications_active</span>
                    {activeAlertCount > 0 && (
                      <span
                        className={`absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold leading-none text-white flex items-center justify-center ring-2 ring-surface ${alertBadgeBg}`}
                      >
                        {activeAlertCount > 9 ? '9+' : activeAlertCount}
                      </span>
                    )}
                  </span>
                  <span className="relative text-[11px] font-bold mt-0.5">Alertas</span>
                </button>

                <button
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
                  <span className="relative material-symbols-outlined" style={{ fontVariationSettings: `'FILL' ${currentTab === 'settings' ? 1 : 0}` }}>settings</span>
                  <span className="relative text-[11px] font-bold mt-0.5">Ajustes</span>
                </button>
              </nav>

            </div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Terms of Service Modal ────────────────────────────── */}
      <AnimatePresence>
        {showToSModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }}
            onClick={closeToSModal}
          >
            <motion.div
              ref={tosPanelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="tos-modal-title"
              tabIndex={-1}
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 20 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="bg-surface rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden focus:outline-none"
              style={{ fontFamily: "'Hanken Grotesk', sans-serif" }}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-surface-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #003f87, #0066cc)' }}>
                    <span className="material-symbols-outlined text-white" style={{ fontSize: 18 }}>gavel</span>
                  </div>
                  <h2 id="tos-modal-title" className="text-base font-extrabold text-ink">Términos de Servicio</h2>
                </div>
                <button
                  onClick={() => setShowToSModal(false)}
                  aria-label="Cerrar"
                  className="ui-btn w-11 h-11 rounded-lg flex items-center justify-center hover:bg-surface-3 transition-colors cursor-pointer bg-transparent border-none"
                >
                  <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 20 }}>close</span>
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="overflow-y-auto flex-1 px-5 py-4 text-ink-700 text-[13px] leading-relaxed space-y-4">
                <p className="text-[11px] text-ink-500 font-semibold uppercase tracking-wider">Última actualización: 18 de diciembre de 2026</p>
                <p className="text-[12px] bg-surface-2 border border-line rounded-lg px-3 py-2">
                  Estos Términos forman parte junto con la{' '}
                  <Link to="/eula" onClick={() => setShowToSModal(false)} className="text-brand-ink font-bold hover:underline">
                    Licencia de Usuario Final (EULA)
                  </Link>
                  , disponible también desde el pie de la pantalla de acceso.
                </p>

                <p>
                  Por favor, lea atentamente estos Términos de Servicio (&ldquo;Términos&rdquo;) antes de utilizar el sitio web{' '}
                  <a href="https://alertasmeteo.vercel.app" target="_blank" rel="noopener noreferrer" className="text-brand-ink font-bold hover:underline">alertasmeteo.vercel.app</a>{' '}
                  (el &ldquo;Servicio&rdquo;) operado por MeteoAlerta España (&ldquo;nosotros&rdquo;, &ldquo;nuestro&rdquo;).
                </p>
                <p>
                  El acceso y uso del Servicio está condicionado a la aceptación y cumplimiento de estos Términos. Estos Términos se aplican a todos los visitantes, usuarios y otras personas que accedan o utilicen el Servicio.
                </p>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">1.</span> Naturaleza del Servicio e Información Meteorológica
                  </h3>
                  <p>
                    MeteoAlerta España es una plataforma independiente de carácter meramente informativo y de alerta temprana que recopila, procesa y retransmite avisos meteorológicos oficiales procedentes de la Agencia Estatal de Meteorología (AEMET).
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-[12px] pl-1">
                    <li><strong>Origen de los datos:</strong> La información y avisos provienen directamente de fuentes públicas oficiales (AEMET).</li>
                    <li><strong>Ausencia de consejo oficial:</strong> Este Servicio no sustituye a los canales de emergencia oficiales de las autoridades de Protección Civil, del Gobierno de España o de las respectivas Comunidades Autónomas. En caso de alertas de riesgo extremo (Nivel Rojo o Naranja), los usuarios deben priorizar siempre las instrucciones de las autoridades competentes.</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">2.</span> Registro de Cuentas y Seguridad
                  </h3>
                  <p>
                    Para recibir alertas personalizadas, los usuarios deben registrarse proporcionando una dirección de correo electrónico válida y establecer una contraseña segura.
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-[12px] pl-1">
                    <li><strong>Responsabilidad de la cuenta:</strong> Usted es responsable de salvaguardar la contraseña que utiliza para acceder al Servicio y de cualquier actividad o acción bajo su contraseña.</li>
                    <li><strong>Precisión de datos:</strong> Al registrarse, se compromete a facilitar información verídica (como su Código Postal) para garantizar la correcta geolocalización de sus avisos.</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">3.</span> Servicios de Notificación (Telegram y Canales de Terceros)
                  </h3>
                  <p>
                    MeteoAlerta España ofrece la posibilidad de sincronizar su cuenta con un Bot de Telegram oficial (<code className="bg-surface-3 px-1 py-0.5 rounded text-xs font-bold">@alertasMeteoBot</code>) para la recepción de alertas meteorológicas automatizadas y previsiones diarias.
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-[12px] pl-1">
                    <li><strong>Configuración manual:</strong> El usuario es responsable de realizar la vinculación inicial a través del bot e introducir su número de teléfono de contacto en su panel de Ajustes si desea activar ciertas notificaciones.</li>
                    <li><strong>Costes del servicio:</strong> El Servicio es gratuito, no obstante, MeteoAlerta España no se hace responsable de las tarifas de datos que su operador móvil pueda aplicar por la recepción de mensajes.</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">4.</span> Limitación de Responsabilidad e Interrupciones del Servicio
                  </h3>
                  <p>
                    MeteoAlerta España se esfuerza por ofrecer un servicio de alta disponibilidad y entrega rápida de avisos, pero <strong>el Servicio se proporciona &ldquo;TAL CUAL&rdquo; y &ldquo;SEGÚN DISPONIBILIDAD&rdquo;</strong>.
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-[12px] pl-1">
                    <li><strong>Retardos y fallos de entrega:</strong> No garantizamos que las alertas se entreguen de forma instantánea o ininterrumpida debido a factores ajenos a nuestro control (caídas de red de operadores de telefonía, cortes de servidores en la API de AEMET, limitaciones del API de Telegram, etc.).</li>
                    <li><strong>Exclusión de daños:</strong> En ningún caso MeteoAlerta España, sus desarrolladores o colaboradores serán responsables de cualquier daño directo, indirecto, incidental o consecuente derivado de la falta de recepción de una alerta meteorológica, de decisiones tomadas basándose en la información del Servicio, o de la indisponibilidad temporal del sitio web.</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">5.</span> Baja del Servicio y Supresión de Datos
                  </h3>
                  <p>Respetamos plenamente su privacidad y el control de sus datos personales bajo el RGPD.</p>
                  <ul className="list-disc list-inside space-y-1 text-[12px] pl-1">
                    <li><strong>Derecho de exclusión:</strong> En cualquier momento, usted puede darse de baja del Servicio y solicitar la eliminación completa de su perfil accediendo a la página dedicada de baja.</li>
                    <li><strong>Eliminación permanente:</strong> Al confirmar su correo electrónico y contraseña en dicha página, se eliminarán de forma inmediata e irreversible todos sus datos de nuestras bases de datos públicas y de autenticación, incluyendo preferencias de alertas, código postal, correo y número de teléfono.</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">6.</span> Modificaciones de los Términos
                  </h3>
                  <p>
                    Nos reservamos el derecho, a nuestra sola discreción, de modificar o reemplazar estos Términos en cualquier momento. Si una revisión es importante, intentaremos proporcionar un aviso con al menos 15 días de antelación a la entrada en vigor de los nuevos términos.
                  </p>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">7.</span> Contacto
                  </h3>
                  <p>
                    Si tiene alguna pregunta sobre estos Términos, por favor póngase en contacto con nosotros a través de los canales de soporte indicados en la pestaña de Información del panel principal de la aplicación.
                  </p>
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-surface-2 flex justify-end">
                <button
                  onClick={() => setShowToSModal(false)}
                  className="px-5 py-2 rounded-lg text-white text-sm font-bold cursor-pointer border-none transition-all duration-200 hover:shadow-lg"
                  style={{ background: 'linear-gradient(135deg, #003f87, #0066cc)' }}
                >
                  Entendido
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Privacy Policy Modal ────────────────────────────────── */}
      <AnimatePresence>
        {showPrivacyModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }}
            onClick={closePrivacyModal}
          >
            <motion.div
              ref={privacyPanelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="privacy-modal-title"
              tabIndex={-1}
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 20 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="bg-surface rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden focus:outline-none"
              style={{ fontFamily: "'Hanken Grotesk', sans-serif" }}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-surface-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #003f87, #0066cc)' }}>
                    <span className="material-symbols-outlined text-white" style={{ fontSize: 18 }}>security</span>
                  </div>
                  <h2 id="privacy-modal-title" className="text-base font-extrabold text-ink">Política de Privacidad</h2>
                </div>
                <button
                  onClick={() => setShowPrivacyModal(false)}
                  aria-label="Cerrar"
                  className="ui-btn w-11 h-11 rounded-lg flex items-center justify-center hover:bg-surface-3 transition-colors cursor-pointer bg-transparent border-none"
                >
                  <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 20 }}>close</span>
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="overflow-y-auto flex-1 px-5 py-4 text-ink-700 text-[13px] leading-relaxed space-y-4">
                <p className="text-[11px] text-ink-500 font-semibold uppercase tracking-wider">Última actualización: 30 de junio de 2026</p>

                <p>
                  En MeteoAlerta España nos tomamos muy en serio la seguridad y confidencialidad de tus datos. De acuerdo con el Reglamento General de Protección de Datos (RGPD) de la UE, esta Política describe cómo gestionamos tu información.
                </p>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">1.</span> Datos que recopilamos
                  </h3>
                  <p>
                    Para prestar el servicio recopilamos exclusivamente los datos mínimos necesarios:
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-[12px] pl-1">
                    <li><strong>Correo electrónico:</strong> Utilizado como identificador de inicio de sesión y canal para el envío opcional de alertas por email.</li>
                    <li><strong>Preferencia geográfica (Código Postal/Provincia):</strong> Exclusivamente para filtrar los avisos y alertas meteorológicas relevantes para tu zona.</li>
                    <li><strong>Suscripción Push:</strong> Para enviarte notificaciones web directas al navegador, guardamos el endpoint de red y las llaves criptográficas públicas correspondientes en Supabase de forma segura.</li>
                    <li><strong>Número de teléfono y Telegram ID (Opcional):</strong> Si decides activar voluntariamente las alertas por SMS o a través de nuestro bot de Telegram.</li>
                  </ul>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">2.</span> Uso y Almacenamiento de Datos
                  </h3>
                  <p>
                    Tus datos se almacenan de forma segura en las bases de datos de **Supabase** (bajo estrictos estándares de encriptación). Los datos se procesan con la única finalidad de automatizar la entrega de las alertas meteorológicas procedentes de AEMET. **Nunca** vendemos, alquilamos ni compartimos tu información personal con anunciantes o terceros.
                  </p>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">3.</span> Cookies y almacenamiento local
                  </h3>
                  <p>
                    Utilizamos cookies técnicas del sistema y el almacenamiento local del navegador (`localStorage`) únicamente para mantener tu sesión activa de forma segura y guardar tus preferencias de diseño (como el filtro de alertas preferidas) en el dispositivo. No utilizamos cookies de rastreo comercial.
                  </p>
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-extrabold text-ink flex items-center gap-2">
                    <span className="text-brand-ink font-bold">4.</span> Derechos del usuario (RGPD)
                  </h3>
                  <p>
                    Tienes derecho a acceder, rectificar o solicitar la supresión de tus datos. Puedes ejercer tu derecho de supresión de forma automática dándote de baja del servicio en tu pestaña de Ajustes o en el enlace correspondiente de la web, lo cual eliminará de forma irreversible toda tu información.
                  </p>
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-surface-2 flex justify-end">
                <button
                  onClick={() => setShowPrivacyModal(false)}
                  className="px-5 py-2 rounded-lg text-white text-sm font-bold cursor-pointer border-none transition-all duration-200 hover:shadow-lg"
                  style={{ background: 'linear-gradient(135deg, #003f87, #0066cc)' }}
                >
                  Cerrar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Technical Support Modal ──────────────────────────────── */}
      <AnimatePresence>
        {showSupportModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }}
            onClick={closeSupportModal}
          >
            <motion.div
              ref={supportPanelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="support-modal-title"
              tabIndex={-1}
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 20 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="bg-surface rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden focus:outline-none"
              style={{ fontFamily: "'Hanken Grotesk', sans-serif" }}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-surface-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #003f87, #0066cc)' }}>
                    <span className="material-symbols-outlined text-white" style={{ fontSize: 18 }}>contact_support</span>
                  </div>
                  <h2 id="support-modal-title" className="text-base font-extrabold text-ink">Soporte Técnico</h2>
                </div>
                <button
                  onClick={() => setShowSupportModal(false)}
                  aria-label="Cerrar"
                  className="ui-btn w-11 h-11 rounded-lg flex items-center justify-center hover:bg-surface-3 transition-colors cursor-pointer bg-transparent border-none"
                >
                  <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 20 }}>close</span>
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="overflow-y-auto flex-1 px-5 py-4 text-ink-700 text-[13px] leading-relaxed space-y-5">
                <p>
                  ¿Tienes algún problema con las notificaciones push o la localización? Puedes enviarnos un reporte directamente o contactar por nuestras redes oficiales.
                </p>

                {/* Contact Form */}
                <div className="space-y-3">
                  <h3 className="font-bold text-xs text-ink uppercase tracking-wider flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-brand-ink">mail</span>
                    Enviar Mensaje
                  </h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      void sendSupportForm(form, setModalSupport);
                    }}
                    onChangeCapture={() => setModalSupport(s => (s.ok || s.error ? IDLE_SUPPORT : s))}
                    className="bg-canvas p-4 rounded-xl border border-line/30 space-y-3"
                  >
                    <div className="space-y-1">
                      <label className="ui-label ml-1" htmlFor="modal-email">
                        Tu email
                      </label>
                      <input
                        className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-ink focus:outline-none focus:border-brand"
                        id="modal-email"
                        name="email"
                        placeholder="ejemplo@correo.es"
                        type="email"
                        autoComplete="email"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="ui-label ml-1" htmlFor="modal-asunto">
                        Asunto
                      </label>
                      <input
                        className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-ink focus:outline-none focus:border-brand"
                        id="modal-asunto"
                        name="subject"
                        placeholder="Ej: Error al activar notificaciones"
                        type="text"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="ui-label ml-1" htmlFor="modal-mensaje">
                        Mensaje
                      </label>
                      <textarea
                        className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-ink focus:outline-none focus:border-brand"
                        id="modal-mensaje"
                        name="message"
                        placeholder="Explica qué problema experimentas..."
                        rows={3}
                        required
                      />
                    </div>
                    <SupportFeedback state={modalSupport} />
                    <button
                      className="w-full ui-btn-primary text-white font-bold text-xs py-2.5 rounded-lg shadow-sm transition-all active:scale-[0.98] disabled:opacity-60 disabled:pointer-events-none"
                      type="submit"
                      disabled={modalSupport.sending}
                    >
                      {modalSupport.sending ? 'Enviando...' : 'Enviar reporte'}
                    </button>
                  </form>
                </div>

                {/* Social Channels */}
                <div className="space-y-3">
                  <h3 className="font-bold text-xs text-ink uppercase tracking-wider flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-brand-ink">share</span>
                    Canales de Contacto Directo
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <a
                      href="https://t.me/alertasMeteoBot"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between p-3 bg-surface border border-line/30 rounded-xl hover:bg-canvas transition-all shadow-sm group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#0088cc]/10 flex items-center justify-center text-[#0088cc] dark:text-sky-300 flex-shrink-0">
                          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.27-.02-.12.02-1.96 1.25-5.54 3.69-.52.36-1 .53-1.42.52-.47-.01-1.37-.26-2.03-.48-.82-.27-1.47-.42-1.42-.88.03-.24.35-.49.97-.75 3.81-1.65 6.35-2.75 7.61-3.3 3.61-1.56 4.36-1.83 4.85-1.84.11 0 .35.03.5.16.13.12.17.28.18.39.01.07.01.14 0 .2z" />
                          </svg>
                        </div>
                        <div>
                          <p className="font-bold text-[11px] text-ink">Telegram</p>
                          <p className="text-[11px] text-ink-500">@alertasMeteoBot</p>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-ink-500 text-[12px] group-hover:text-brand-ink">open_in_new</span>
                    </a>

                    <a
                      href="https://twitter.com/AlertasMeteoES"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between p-3 bg-surface border border-line/30 rounded-xl hover:bg-canvas transition-all shadow-sm group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#1DA1F2]/10 flex items-center justify-center text-[#1DA1F2] flex-shrink-0">
                          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                          </svg>
                        </div>
                        <div>
                          <p className="font-bold text-[11px] text-ink">X (Twitter)</p>
                          <p className="text-[11px] text-ink-500">@AlertasMeteoES</p>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-ink-500 text-[12px] group-hover:text-brand-ink">open_in_new</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-surface-2 flex justify-end">
                <button
                  onClick={() => setShowSupportModal(false)}
                  className="px-5 py-2 rounded-lg text-white text-sm font-bold cursor-pointer border-none transition-all duration-200 hover:shadow-lg"
                  style={{ background: 'linear-gradient(135deg, #003f87, #0066cc)' }}
                >
                  Cerrar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
