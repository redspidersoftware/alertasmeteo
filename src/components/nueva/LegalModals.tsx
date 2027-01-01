import { useNueva } from './NuevaContext';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { APP_URL, APP_DISPLAY_URL } from '../../lib/runtime';

export const LegalModals = () => {
  const { showToSModal, setShowToSModal, showPrivacyModal, setShowPrivacyModal, tosPanelRef, privacyPanelRef, closeToSModal, closePrivacyModal } = useNueva();

  return (
    <>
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
                    <span className="material-symbols-outlined text-white" style={{ fontSize: 18 }} aria-hidden="true">gavel</span>
                  </div>
                  <h2 id="tos-modal-title" className="text-base font-extrabold text-ink">Términos de Servicio</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowToSModal(false)}
                  aria-label="Cerrar"
                  className="ui-btn w-11 h-11 rounded-lg flex items-center justify-center hover:bg-surface-3 transition-colors cursor-pointer bg-transparent border-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 20 }} aria-hidden="true">close</span>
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
                  <a href={APP_URL} target="_blank" rel="noopener noreferrer" className="text-brand-ink font-bold hover:underline">{APP_DISPLAY_URL}</a>{' '}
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
                    <li><strong>Configuración manual:</strong> El usuario es responsable de realizar la vinculación inicial a través del bot de Telegram para activar las notificaciones de ese canal.</li>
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
                    <li><strong>Eliminación permanente:</strong> Al confirmar su correo electrónico y contraseña en dicha página, se eliminarán de forma inmediata e irreversible todos sus datos de nuestras bases de datos públicas y de autenticación, incluyendo preferencias de alertas, código postal y correo electrónico.</li>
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
                  type="button"
                  onClick={() => setShowToSModal(false)}
                  className="px-5 py-2 rounded-lg text-white text-sm font-bold cursor-pointer border-none transition-all duration-200 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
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
                    <span className="material-symbols-outlined text-white" style={{ fontSize: 18 }} aria-hidden="true">security</span>
                  </div>
                  <h2 id="privacy-modal-title" className="text-base font-extrabold text-ink">Política de Privacidad</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(false)}
                  aria-label="Cerrar"
                  className="ui-btn w-11 h-11 rounded-lg flex items-center justify-center hover:bg-surface-3 transition-colors cursor-pointer bg-transparent border-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 20 }} aria-hidden="true">close</span>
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
                    <li><strong>Telegram ID (Opcional):</strong> Si decides activar voluntariamente las alertas a través de nuestro bot de Telegram.</li>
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
                  type="button"
                  onClick={() => setShowPrivacyModal(false)}
                  className="px-5 py-2 rounded-lg text-white text-sm font-bold cursor-pointer border-none transition-all duration-200 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                  style={{ background: 'linear-gradient(135deg, #003f87, #0066cc)' }}
                >
                  Cerrar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
