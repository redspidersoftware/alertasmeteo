import { useEffect, useRef, useState } from 'react';

interface AnimatedCountProps {
    value: number;
    className?: string;
}

/**
 * Contador animado (easing cúbico, 350 ms) para cifras que cambian al
 * refrescar las alertas. Respeta prefers-reduced-motion (salta al valor).
 * Siempre con tabular-nums para que los dígitos no bailen.
 */
export const AnimatedCount = ({ value, className = '' }: AnimatedCountProps) => {
    const [display, setDisplay] = useState(value);
    const currentRef = useRef(value);

    useEffect(() => {
        const from = currentRef.current;
        if (from === value) return;

        const reduce =
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        const start = performance.now();
        const duration = 350;
        let raf = 0;

        const step = (t: number) => {
            if (reduce) {
                currentRef.current = value;
                setDisplay(value);
                return;
            }
            const p = Math.min(1, (t - start) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            const next = Math.round(from + (value - from) * eased);
            currentRef.current = next;
            setDisplay(next);
            if (p < 1) raf = requestAnimationFrame(step);
            else currentRef.current = value;
        };

        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
    }, [value]);

    return <span className={`tabular-nums ${className}`}>{display}</span>;
};
