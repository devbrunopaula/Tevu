'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

/** Scale column px widths proportionally so the table fills the scroll container when under-sized. */
export function useFillTableColumnWidths(widths: Record<string, number>, orderedColumnIds: readonly string[], enabled: boolean) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [containerWidth, setContainerWidth] = useState(0);

    useEffect(() => {
        if (!enabled) {
            return;
        }
        const el = containerRef.current;
        if (!el) {
            return;
        }
        const measure = () => setContainerWidth(el.clientWidth);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [enabled]);

    const filledWidths = useMemo(() => {
        if (!enabled || containerWidth <= 0) {
            return widths;
        }
        const sum = orderedColumnIds.reduce((total, id) => total + (widths[id] ?? 0), 0);
        if (sum <= 0 || sum >= containerWidth) {
            return widths;
        }
        const ratio = containerWidth / sum;
        const next: Record<string, number> = { ...widths };
        for (const id of orderedColumnIds) {
            const base = widths[id];
            if (base != null) {
                next[id] = Math.round(base * ratio);
            }
        }
        return next;
    }, [containerWidth, enabled, orderedColumnIds, widths]);

    return { containerRef, filledWidths };
}