/**
 * Bloques de esqueleto con barrido (.skeleton, src/index.css).
 * Se usan en rutas lazy (App.tsx), lista de alertas, mapa y radar para
 * percibir la carga como continuidad del layout en vez de un spinner.
 */

export const Skeleton = ({ className = '' }: { className?: string }) => (
    <div className={`skeleton ${className}`} aria-hidden="true" />
);

/** Réplica de la tarjeta de alerta de la lista (barra de severidad + líneas). */
export const AlertCardSkeleton = () => (
    <div
        className="bg-surface rounded-xl border border-line/30 flex min-h-[120px] overflow-hidden"
        aria-hidden="true"
    >
        <Skeleton className="w-1.5 flex-shrink-0 rounded-none" />
        <div className="p-4 flex-grow space-y-2.5">
            <div className="flex justify-between items-center">
                <Skeleton className="h-4 w-24 rounded-full" />
                <Skeleton className="h-3 w-8 rounded" />
            </div>
            <Skeleton className="h-3.5 w-3/4 rounded" />
            <Skeleton className="h-3 w-1/2 rounded" />
            <Skeleton className="h-3 w-2/3 rounded" />
            <Skeleton className="h-1 w-full rounded-full" />
        </div>
    </div>
);

/** Shell completo (sidebar + cabecera + tarjetas) para el fallback de rutas. */
export const AppShellSkeleton = () => (
    <div className="min-h-screen w-full bg-canvas flex" aria-hidden="true">
        <aside className="hidden md:flex flex-col items-center gap-5 w-16 lg:w-20 py-6 border-r border-line/20 bg-surface-3">
            {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="w-12 h-12 rounded-2xl" />
            ))}
        </aside>
        <div className="flex-grow p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1600px] mx-auto w-full">
            <div className="flex items-center justify-between gap-4">
                <div className="space-y-2">
                    <Skeleton className="h-3 w-28 rounded-full" />
                    <Skeleton className="h-5 w-48 rounded" />
                </div>
                <div className="flex gap-2">
                    <Skeleton className="h-8 w-24 rounded-full" />
                    <Skeleton className="h-8 w-8 rounded-xl" />
                </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-3">
                    <Skeleton className="h-[320px] lg:h-[440px] rounded-xl" />
                </div>
                <div className="space-y-3">
                    <AlertCardSkeleton />
                    <AlertCardSkeleton />
                </div>
            </div>
        </div>
    </div>
);

/** Placeholder del mapa mientras carga el chunk de Leaflet. */
export const MapSkeleton = () => (
    <div
        className="w-full h-full relative overflow-hidden bg-surface-2"
        aria-hidden="true"
    >
        <div className="absolute inset-0 opacity-40 bg-[radial-gradient(circle_at_30%_40%,rgb(var(--brand-rgb)/0.18),transparent_55%),radial-gradient(circle_at_75%_65%,rgb(var(--brand-rgb)/0.12),transparent_50%)]" />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-2">
            <Skeleton className="w-10 h-10 rounded-full" />
            <Skeleton className="h-3 w-32 rounded-full" />
        </div>
        <Skeleton className="absolute left-4 bottom-4 w-44 h-16 rounded-xl" />
    </div>
);
