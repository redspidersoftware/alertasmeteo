import type { SupportState } from './shared';

export const SupportFeedback = ({ state }: { state: SupportState }) => (
  <>
    {state.ok && (
      <p className="text-xs text-green-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2.5 flex items-start gap-2" role="status">
        <span className="material-symbols-outlined text-sm text-green-600 mt-0.5" aria-hidden="true">check_circle</span>
        Mensaje enviado correctamente. Te contactaremos pronto.
      </p>
    )}
    {state.error && (
      <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5 flex items-start gap-2" role="alert">
        <span className="material-symbols-outlined text-sm text-red-500 mt-0.5" aria-hidden="true">error</span>
        {state.error}
      </p>
    )}
  </>
);
