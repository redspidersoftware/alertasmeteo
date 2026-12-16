import { useMemo } from 'react';

/**
 * Fondo atmosférico decorativo para las pantallas de acceso.
 * El efecto se elige por estación del mes (hemisferio norte, España):
 * invierno → nieve, primavera → lluvia, verano → calor, otoño → viento.
 * Todo es decorativo (aria-hidden) y respeta prefers-reduced-motion
 * vía la regla global de src/index.css.
 */

type Effect = 'snow' | 'rain' | 'heat' | 'wind';

const effectForMonth = (month: number): Effect => {
    if (month === 11 || month <= 1) return 'snow';
    if (month <= 4) return 'rain';
    if (month <= 7) return 'heat';
    return 'wind';
};

interface Particle {
    id: number;
    style: React.CSSProperties;
    className: string;
}

const buildParticles = (effect: Effect): Particle[] => {
    const count = effect === 'rain' ? 18 : effect === 'snow' ? 16 : effect === 'wind' ? 8 : 6;
    return Array.from({ length: count }, (_, i) => {
        const seed = (i * 37) % 100;
        let className = '';
        let style: React.CSSProperties = {};

        if (effect === 'rain') {
            className = 'weather-rain absolute w-[2px] h-12 bg-gradient-to-b from-transparent to-[rgb(var(--brand-rgb)/0.35)]';
            style = {
                left: `${seed}%`,
                top: '-15%',
                animationDuration: `${1.6 + (i % 4) * 0.35}s`,
                animationDelay: `${(i % 7) * 0.4}s`,
            };
        } else if (effect === 'snow') {
            className = 'weather-snow absolute w-2 h-2 rounded-full bg-[rgb(var(--brand-rgb)/0.28)] blur-[1px]';
            style = {
                left: `${seed}%`,
                top: '-8%',
                animationDuration: `${6 + (i % 5)}s`,
                animationDelay: `${(i % 8) * 0.9}s`,
            };
        } else if (effect === 'wind') {
            className = 'weather-wind absolute h-[2px] w-20 bg-gradient-to-r from-transparent to-[rgb(var(--brand-rgb)/0.3)]';
            style = {
                top: `${8 + seed}%`,
                animationDuration: `${3.5 + (i % 4)}s`,
                animationDelay: `${(i % 6) * 0.7}s`,
            };
        } else {
            className = 'weather-heat absolute h-1 w-24 bg-orange-400/25 blur-xl';
            style = {
                left: `${seed}%`,
                top: `${60 + (i % 4) * 10}%`,
                animationDuration: `${5 + (i % 3)}s`,
                animationDelay: `${(i % 5) * 1.1}s`,
            };
        }

        return { id: i, style, className };
    });
};

export const AuthBackdrop = () => {
    const effect = effectForMonth(new Date().getMonth());
    const particles = useMemo(() => buildParticles(effect), [effect]);

    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {/* Malla de marca */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgb(var(--brand-rgb)/0.12),transparent_55%),radial-gradient(ellipse_at_85%_100%,rgb(var(--brand-rgb)/0.10),transparent_50%)]" />

            {/* Nubes lentas */}
            <div className="auth-cloud absolute -top-24 -left-16 w-72 h-40 rounded-full bg-brand/[0.07] blur-3xl" />
            <div
                className="auth-cloud absolute top-1/3 -right-20 w-80 h-44 rounded-full bg-brand/[0.06] blur-3xl"
                style={{ animationDelay: '-12s' }}
            />
            <div
                className="auth-cloud absolute bottom-0 left-1/4 w-64 h-36 rounded-full bg-brand/[0.05] blur-3xl"
                style={{ animationDelay: '-22s' }}
            />

            {/* Partículas de la estación */}
            {particles.map((p) => (
                <span key={p.id} className={p.className} style={p.style} />
            ))}
        </div>
    );
};
