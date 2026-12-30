import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';
import { getAlerts, getNationalPrediction } from '../../services/aemet';
import { saveAlertsCache, loadAlertsCache } from '../../services/alertsCache';
import { filterAlertsByPreferences, normalizePhenomenon } from '../../services/alertFilter';
import { updateUser } from '../../services/userService';
import { supabase } from '../../lib/supabase';
import type { WeatherAlert, NationalPrediction } from '../../types';
import { usePushNotifications } from '../../hooks/usePushNotifications';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { logger } from '../../utils/logger';
import { useDarkMode } from '../../hooks/useDarkMode';
import { useModalFocus } from '../../hooks/useModalFocus';
import { getAlertTiming, useNow } from '../../hooks/useAlertDynamics';
import { SEVERITY_CARD, severityRank, severityShortLabel } from '../../theme/severity';
import { IDLE_SUPPORT } from './shared';
import { useAuthForms } from './useAuthForms';
import type { SupportState, Tab } from './shared';

export function useNuevaState() {
  const { user, logout, refreshProfile, recoveryMode, clearRecoveryMode, initializing } = useAuth();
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
  const auth = useAuthForms();
  const [selectedAlert, setSelectedAlert] = useState<WeatherAlert | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  // Tarjeta de la lista con descripción expandida (acordeón in-situ)
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);


  // Alerts State
  const [alerts, setAlerts] = useState<WeatherAlert[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  // Reloj compartido (hook useNow): actualiza cada 60 s el "hace X min" y la cuenta atrás
  const now = useNow(60_000);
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

  // Fetch real AEMET alerts (exclude green/Minor and non-Spanish).
  // Si falla (sin conexión, worker caído) se usa la última copia guardada.
  const loadAlerts = useCallback(async () => {
    try {
      const data = await getAlerts();
      const relevant = data.filter(a => a.severity !== 'green' && a.language.startsWith('es'));
      setAlerts(relevant);
      setAlertsError(false);
      setLastUpdatedAt(Date.now());
      saveAlertsCache(relevant);
    } catch (error) {
      logger.error('[Alerts] No se pudieron cargar las alertas:', error);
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
        logger.error('[Zona] No se pudo cargar la zona del usuario:', err);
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
        setPrefPhenomena(user.preferredEventTypes.map(normalizePhenomenon));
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
      logger.error("Error saving settings:", err);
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
  const alertBadgeBg = topSeverity ? SEVERITY_CARD[topSeverity].bar : 'bg-ink-500';

  // Agrupación por zona (primer tramo de `area`), ordenada por severidad máxima
  const groupedAlerts = useMemo(() => {
    const groups = new Map<string, WeatherAlert[]>();
    visibleAlerts.forEach((a) => {
      const key = (a.area || 'Sin zona').split(/[;,/]/)[0]?.trim() || 'Sin zona';
      const list = groups.get(key);
      if (list) list.push(a);
      else groups.set(key, [a]);
    });
    const maxRank = (list: WeatherAlert[]) =>
      Math.max(...list.map((a) => severityRank(a.severity)));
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
  // Enlace canónico según el dominio desde el que se navega (antes estaba
  // hardcodeado a alertasmeteo.vercel.app y los previews/deploy de prueba
  // compartían un enlace ajeno al sitio real).
  const alertLink = (id: string) => `${window.location.origin}/?alert=${encodeURIComponent(id)}`;
  const shareAlert = async (alert: WeatherAlert) => {
    const severityLabel = severityShortLabel(alert.severity);
    const text = `⚠️ ALERTA ${severityLabel}: ${alert.event}\n📍 ${alert.area}\n\n${alert.description ? alert.description.substring(0, 200) + '...' : ''}\n\n🔗 Ver en MeteoAlerta: ${alertLink(alert.id)}`;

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
    const severityLabel = severityShortLabel(alert.severity);
    const text = `⚠️ ALERTA ${severityLabel}: ${alert.event}\n📍 ${alert.area}\n\n🔗 Ver: ${alertLink(alert.id)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const shareAlertTelegram = (alert: WeatherAlert) => {
    const severityLabel = severityShortLabel(alert.severity);
    const text = `⚠️ ALERTA ${severityLabel}: ${alert.event}\n📍 ${alert.area}\n\n🔗 Ver: ${alertLink(alert.id)}`;
    window.open(`https://t.me/share/url?url=${encodeURIComponent(alertLink(alert.id))}&text=${encodeURIComponent(text)}`, '_blank');
  };

  const copyAlertLink = (alert: WeatherAlert) => {
    navigator.clipboard.writeText(alertLink(alert.id));
    setCopiedLinkId(alert.id);
    window.setTimeout(() => setCopiedLinkId(null), 2000);
  };

  return {
    ...auth,
    user,
    logout,
    refreshProfile,
    recoveryMode,
    clearRecoveryMode,
    initializing,
    pushStatus,
    pushError,
    pushSubscribe,
    pushUnsubscribe,
    online,
    installState,
    installApp,
    isIOS,
    darkMode,
    toggleDarkMode,
    showToSModal,
    setShowToSModal,
    showPrivacyModal,
    setShowPrivacyModal,
    showSupportModal,
    setShowSupportModal,
    tosPanelRef,
    privacyPanelRef,
    supportPanelRef,
    closeToSModal,
    closePrivacyModal,
    closeSupportModal,
    infoSupport,
    setInfoSupport,
    modalSupport,
    setModalSupport,
    sendSupportForm,
    currentTab,
    setCurrentTab,
    selectedAlert,
    setSelectedAlert,
    videoReady,
    setVideoReady,
    expandedCardId,
    setExpandedCardId,
    alerts,
    setAlerts,
    alertsLoading,
    setAlertsLoading,
    alertsError,
    setAlertsError,
    refreshing,
    setRefreshing,
    lastUpdatedAt,
    setLastUpdatedAt,
    now,
    userZoneAlerts,
    setUserZoneAlerts,
    prediction,
    setPrediction,
    predictionError,
    setPredictionError,
    predictionLoading,
    setPredictionLoading,
    loadPrediction,
    prefSeverities,
    setPrefSeverities,
    prefPhenomena,
    setPrefPhenomena,
    postalCodeInput,
    setPostalCodeInput,
    avatarUrl,
    setAvatarUrl,
    saveStatus,
    setSaveStatus,
    copiedLinkId,
    setCopiedLinkId,
    loadAlerts,
    handleRefreshAlerts,
    zoneOnly,
    setZoneOnly,
    zoneStatus,
    setZoneStatus,
    searchParams,
    setSearchParams,
    handleSeverityToggle,
    handlePhenomenonToggle,
    handlePostalCodeUpdate,
    handleSaveChanges,
    filteredAlerts,
    hasZone,
    effectiveZoneOnly,
    zoneIds,
    visibleAlerts,
    activeAlertCount,
    topSeverity,
    alertBadgeBg,
    groupedAlerts,
    alertRows,
    detailTiming,
    alertLink,
    shareAlert,
    shareAlertWhatsApp,
    shareAlertTelegram,
    copyAlertLink,
  };
}
