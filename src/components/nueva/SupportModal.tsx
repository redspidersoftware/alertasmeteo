import { useNueva } from './NuevaContext';
import { motion, AnimatePresence } from 'framer-motion';
import { IDLE_SUPPORT } from './shared';
import { SupportFeedback } from './SupportFeedback';

export const SupportModal = () => {
  const { showSupportModal, setShowSupportModal, supportPanelRef, closeSupportModal, modalSupport, setModalSupport, sendSupportForm } = useNueva();

  return (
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
                    <span className="material-symbols-outlined text-white" style={{ fontSize: 18 }} aria-hidden="true">contact_support</span>
                  </div>
                  <h2 id="support-modal-title" className="text-base font-extrabold text-ink">Soporte Técnico</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSupportModal(false)}
                  aria-label="Cerrar"
                  className="ui-btn w-11 h-11 rounded-lg flex items-center justify-center hover:bg-surface-3 transition-colors cursor-pointer bg-transparent border-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span className="material-symbols-outlined text-ink-500" style={{ fontSize: 20 }} aria-hidden="true">close</span>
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
                    <span className="material-symbols-outlined text-[16px] text-brand-ink" aria-hidden="true">mail</span>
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
                        className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand"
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
                        className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand"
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
                        className="w-full bg-surface border border-line rounded-lg px-3 py-2 text-xs text-ink focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand"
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
                      aria-busy={modalSupport.sending}
                    >
                      {modalSupport.sending ? 'Enviando...' : 'Enviar reporte'}
                    </button>
                  </form>
                </div>

                {/* Social Channels */}
                <div className="space-y-3">
                  <h3 className="font-bold text-xs text-ink uppercase tracking-wider flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-brand-ink" aria-hidden="true">share</span>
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
                          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69.01-.03.01-.14-.07-.2-.08-.06-.19-.04-.27-.02-.12.02-1.96 1.25-5.54 3.69-.52.36-1 .53-1.42.52-.47-.01-1.37-.26-2.03-.48-.82-.27-1.47-.42-1.42-.88.03-.24.35-.49.97-.75 3.81-1.65 6.35-2.75 7.61-3.3 3.61-1.56 4.36-1.83 4.85-1.84.11 0 .35.03.5.16.13.12.17.28.18.39.01.07.01.14 0 .2z" />
                          </svg>
                        </div>
                        <div>
                          <p className="font-bold text-[11px] text-ink">Telegram</p>
                          <p className="text-[11px] text-ink-500">@alertasMeteoBot</p>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-ink-500 text-[12px] group-hover:text-brand-ink" aria-hidden="true">open_in_new</span>
                    </a>

                    <a
                      href="https://twitter.com/AlertasMeteoES"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between p-3 bg-surface border border-line/30 rounded-xl hover:bg-canvas transition-all shadow-sm group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#1DA1F2]/10 flex items-center justify-center text-[#1DA1F2] flex-shrink-0">
                          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                          </svg>
                        </div>
                        <div>
                          <p className="font-bold text-[11px] text-ink">X (Twitter)</p>
                          <p className="text-[11px] text-ink-500">@AlertasMeteoES</p>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-ink-500 text-[12px] group-hover:text-brand-ink" aria-hidden="true">open_in_new</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-surface-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowSupportModal(false)}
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
  );
};
