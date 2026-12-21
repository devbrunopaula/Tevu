'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

/** Scale column px widths to grow or shrink relative to the scroll container. */
export function useFillTableColumnWidths(
    widths: Record<string, number>,
    orderedColumnIds: readonly string[],
    growToContainer: boolean,
    /** Visual/SSR fixtures when ResizeObserver does not run. */
    ssrContainerWidth?: number,
    shrinkToContainer = false,
) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [containerWidth, setContainerWidth] = useState(0);

    useEffect(() => {
        if (!growToContainer && !shrinkToContainer) {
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
    }, [growToContainer, shrinkToContainer]);

    const { filledWidths, fillToContainer } = useMemo(() => {
        const targetWidth = containerWidth > 0 ? containerWidth : (ssrContainerWidth ?? 0);
        const sum = orderedColumnIds.reduce((total, id) => total + (widths[id] ?? 0), 0);
        if (targetWidth <= 0 || sum <= 0) {
            return { filledWidths: widths, fillToContainer: false };
        }
        if (sum < targetWidth && growToContainer) {
            const ratio = targetWidth / sum;
            const next: Record<string, number> = { ...widths };
            for (const id of orderedColumnIds) {
                const base = widths[id];
                if (base != null) {
                    next[id] = Math.round(base * ratio);
                }
            }
            return { filledWidths: next, fillToContainer: true };
        }
        if (sum > targetWidth && shrinkToContainer) {
            const cellPaddingFudge = orderedColumnIds.length * 14;
            const effectiveTarget = Math.max(280, targetWidth - cellPaddingFudge);
            const ratio = effectiveTarget / sum;
            const next: Record<string, number> = { ...widths };
            for (const id of orderedColumnIds) {
                const base = widths[id];
                if (base != null) {
                    next[id] = Math.round(base * ratio);
                }
            }
            return { filledWidths: next, fillToContainer: false };
        }
        return { filledWidths: widths, fillToContainer: false };
    }, [containerWidth, growToContainer, orderedColumnIds, shrinkToContainer, ssrContainerWidth, widths]);

    return { containerRef, filledWidths, fillToContainer };
}