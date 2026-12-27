'use client';

import { fetchLoadsColumnWidthsProfile, saveLoadsColumnWidthsForBucket } from '@/lib/account/client-loads-column-widths';
import { readLoadsColumnWidthsForBucket, type LoadsColumnWidthsProfile } from '@/lib/account/loads-column-widths';
import {
    clampColumnWidth,
    defaultWidthsMap,
    layoutWidthBucket,
    LAYOUT_WIDTH_BUCKET_BREAKPOINT_PX,
    readColumnWidthsFromLocalStorage,
    resolveColumnWidths,
    sanitizeStoredOverrides,
    widthsDifferFromDefaults,
    writeColumnWidthsToLocalStorage,
    type ColumnWidthDef,
    type LayoutWidthBucket,
} from '@/lib/table/column-width-persistence';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

export type ColumnDefsForBucket = (bucket: LayoutWidthBucket) => readonly ColumnWidthDef[];

type ResizeDrag = {
    columnId: string;
    pointerId: number;
    startX: number;
    startWidth: number;
};

export type UsePersistentColumnWidthsOptions = {
    tableId: string;
    userId: string;
    tenantId: string;
    columns: readonly ColumnWidthDef[] | ColumnDefsForBucket;
    /** When false, skips Supabase sync (visual fixtures). Defaults to true. */
    syncToProfile?: boolean;
    /** Playwright/SSR fixtures — seed bucket defaults before client effects run. */
    ssrLayoutBucket?: LayoutWidthBucket;
};

export function usePersistentColumnWidths({
    tableId,
    userId,
    tenantId,
    columns: columnsInput,
    syncToProfile = true,
    ssrLayoutBucket,
}: UsePersistentColumnWidthsOptions) {
    const columnDefsForBucket = typeof columnsInput === 'function' ? columnsInput : () => columnsInput;
    const seedBucket = ssrLayoutBucket ?? 'desktop';
    const [bucket, setBucket] = useState<LayoutWidthBucket>(seedBucket);
    const columns = useMemo(() => columnDefsForBucket(bucket), [bucket, columnDefsForBucket]);
    const defaults = useMemo(() => defaultWidthsMap(columns), [columns]);
    const [widths, setWidths] = useState<Record<string, number>>(() => defaultWidthsMap(columnDefsForBucket(seedBucket)));
    const [activeResizeColumnId, setActiveResizeColumnId] = useState<string | null>(null);
    const dragRef = useRef<ResizeDrag | null>(null);
    const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const serverHydratedRef = useRef(false);
    const widthsRef = useRef(widths);
    widthsRef.current = widths;

    const columnById = useMemo(() => new Map(columns.map((col) => [col.id, col])), [columns]);

    const applyWidths = useCallback(
        (next: Record<string, number>) => {
            setWidths(resolveColumnWidths(columns, next));
        },
        [columns],
    );

    const persist = useCallback(
        (resolved: Record<string, number>) => {
            writeColumnWidthsToLocalStorage(tableId, userId, tenantId, bucket, columns, resolved);
            if (!syncToProfile) {
                return;
            }
            if (persistTimerRef.current) {
                clearTimeout(persistTimerRef.current);
            }
            persistTimerRef.current = setTimeout(() => {
                const overrides = sanitizeStoredOverrides(columns, resolved);
                void saveLoadsColumnWidthsForBucket(tenantId, bucket, overrides);
            }, 450);
        },
        [bucket, columns, syncToProfile, tableId, tenantId, userId],
    );

    const loadBucketWidths = useCallback(
        (targetBucket: LayoutWidthBucket, serverProfile: LoadsColumnWidthsProfile | null = null) => {
            const fromLocal = readColumnWidthsFromLocalStorage(tableId, userId, tenantId, targetBucket, columns);
            if (fromLocal) {
                return fromLocal;
            }
            if (serverProfile) {
                const fromServer = readLoadsColumnWidthsForBucket(serverProfile, tenantId, targetBucket);
                if (fromServer) {
                    return resolveColumnWidths(columns, fromServer);
                }
            }
            return resolveColumnWidths(columns, null);
        },
        [columns, tableId, tenantId, userId],
    );

    useLayoutEffect(() => {
        if (!userId || !tenantId) {
            applyWidths(defaults);
            return;
        }
        const viewport = typeof window !== 'undefined' ? window.innerWidth : LAYOUT_WIDTH_BUCKET_BREAKPOINT_PX;
        const nextBucket = layoutWidthBucket(viewport);
        setBucket(nextBucket);
        const hydrated = loadBucketWidths(nextBucket);
        applyWidths(hydrated);
    }, [applyWidths, defaults, loadBucketWidths, tenantId, userId]);

    useEffect(() => {
        if (!syncToProfile || !userId || !tenantId || serverHydratedRef.current) {
            return;
        }
        serverHydratedRef.current = true;
        void fetchLoadsColumnWidthsProfile().then((profile) => {
            if (!profile) {
                return;
            }
            const viewport = window.innerWidth;
            const nextBucket = layoutWidthBucket(viewport);
            const merged = loadBucketWidths(nextBucket, profile);
            applyWidths(merged);
            writeColumnWidthsToLocalStorage(tableId, userId, tenantId, nextBucket, columns, merged);
        });
    }, [applyWidths, columns, loadBucketWidths, syncToProfile, tableId, tenantId, userId]);

    useEffect(() => {
        const onResize = () => {
            const nextBucket = layoutWidthBucket(window.innerWidth);
            setBucket((current) => {
                if (current === nextBucket) {
                    return current;
                }
                const hydrated = loadBucketWidths(nextBucket);
                applyWidths(hydrated);
                return nextBucket;
            });
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, [applyWidths, loadBucketWidths]);

    useEffect(
        () => () => {
            if (persistTimerRef.current) {
                clearTimeout(persistTimerRef.current);
            }
        },
        [],
    );

    const getWidth = useCallback((columnId: string) => widths[columnId] ?? columnById.get(columnId)?.defaultWidth ?? 0, [columnById, widths]);

    const isCustom = useMemo(() => widthsDifferFromDefaults(columns, widths), [columns, widths]);

    const resetWidths = useCallback(() => {
        const resolved = resolveColumnWidths(columns, null);
        applyWidths(resolved);
        persist(resolved);
        setActiveResizeColumnId(null);
        dragRef.current = null;
    }, [applyWidths, columns, persist]);

    const endDrag = useCallback(
        (event: PointerEvent) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) {
                return;
            }
            dragRef.current = null;
            setActiveResizeColumnId(null);
            try {
                (event.target as Element | null)?.releasePointerCapture?.(event.pointerId);
            } catch {
                /* already released */
            }
            persist(widthsRef.current);
        },
        [persist],
    );

    const onPointerMove = useCallback(
        (event: PointerEvent) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) {
                return;
            }
            event.preventDefault();
            const def = columnById.get(drag.columnId);
            if (!def) {
                return;
            }
            const delta = event.clientX - drag.startX;
            const next = clampColumnWidth(drag.startWidth + delta, def);
            setWidths((current) => ({ ...current, [drag.columnId]: next }));
        },
        [columnById],
    );

    useEffect(() => {
        window.addEventListener('pointermove', onPointerMove, { passive: false });
        window.addEventListener('pointerup', endDrag);
        window.addEventListener('pointercancel', endDrag);
        return () => {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', endDrag);
            window.removeEventListener('pointercancel', endDrag);
        };
    }, [endDrag, onPointerMove]);

    const beginResize = useCallback(
        (columnId: string, event: React.PointerEvent<HTMLSpanElement>) => {
            if (event.pointerType !== 'touch' && event.button !== 0) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const def = columnById.get(columnId);
            if (!def) {
                return;
            }
            const startWidth = getWidth(columnId);
            dragRef.current = { columnId, pointerId: event.pointerId, startX: event.clientX, startWidth };
            setActiveResizeColumnId(columnId);
            event.currentTarget.setPointerCapture(event.pointerId);
        },
        [columnById, getWidth],
    );

    const onResizeDoubleClick = useCallback(
        (event: React.MouseEvent) => {
            if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            resetWidths();
        },
        [resetWidths],
    );

    return {
        bucket,
        widths,
        getWidth,
        isCustom,
        resetWidths,
        beginResize,
        onResizeDoubleClick,
        activeResizeColumnId,
        resizableColumnIds: useMemo(() => new Set(columns.map((col) => col.id)), [columns]),
    };
}