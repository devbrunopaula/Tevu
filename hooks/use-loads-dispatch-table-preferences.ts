'use client';

import { fetchLoadsColumnWidthsProfile, saveLoadsHiddenColumns } from '@/lib/account/client-loads-column-widths';
import { readLoadsHiddenColumns, type LoadsTablePreferencesProfile } from '@/lib/account/loads-column-widths';
import type { AppRole } from '@/lib/auth/access';
import {
    defaultLoadsColumnVisibility,
    loadsColumnVisibilityDiffersFromDefault,
    loadsColumnVisibilityFromHidden,
    sanitizeHiddenLoadsColumns,
    type LoadsColumnVisibility,
    type LoadsToggleableColumnId,
} from '@/lib/loads/column-visibility';
import { isDispatchDataColumnVisible } from '@/lib/loads/column-visibility';
import type { DispatchColumn } from '@/lib/loads/dispatch';
import { LOADS_DISPATCH_TABLE_ID, loadsDispatchColumnDefsForBucket } from '@/lib/loads/resizable-table-columns';
import {
    readColumnVisibilityFromLocalStorage,
    writeColumnVisibilityToLocalStorage,
} from '@/lib/table/column-visibility-persistence';
import { usePersistentColumnWidths } from '@/hooks/use-persistent-column-widths';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

export type UseLoadsDispatchTablePreferencesOptions = {
    userId: string;
    tenantId: string;
    role: AppRole | null;
    syncToProfile?: boolean;
    ssrLayoutBucket?: import('@/lib/table/column-width-persistence').LayoutWidthBucket;
};

export function useLoadsDispatchTablePreferences({
    userId,
    tenantId,
    role,
    syncToProfile = true,
    ssrLayoutBucket,
}: UseLoadsDispatchTablePreferencesOptions) {
    const widths = usePersistentColumnWidths({
        tableId: LOADS_DISPATCH_TABLE_ID,
        userId,
        tenantId,
        columns: loadsDispatchColumnDefsForBucket,
        syncToProfile,
        ssrLayoutBucket,
    });

    const [visibility, setVisibility] = useState<LoadsColumnVisibility>(() => defaultLoadsColumnVisibility());
    const visibilityPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const visibilityServerHydratedRef = useRef(false);

    const loadVisibility = useCallback(
        (serverProfile: LoadsTablePreferencesProfile | null = null) => {
            const fromLocal = readColumnVisibilityFromLocalStorage(LOADS_DISPATCH_TABLE_ID, userId, tenantId);
            if (fromLocal) {
                return fromLocal;
            }
            if (serverProfile) {
                const hidden = readLoadsHiddenColumns(serverProfile, tenantId);
                if (hidden) {
                    return loadsColumnVisibilityFromHidden(hidden);
                }
            }
            return defaultLoadsColumnVisibility();
        },
        [tenantId, userId],
    );

    const persistVisibility = useCallback(
        (next: LoadsColumnVisibility) => {
            writeColumnVisibilityToLocalStorage(LOADS_DISPATCH_TABLE_ID, userId, tenantId, next);
            if (!syncToProfile) {
                return;
            }
            if (visibilityPersistTimerRef.current) {
                clearTimeout(visibilityPersistTimerRef.current);
            }
            visibilityPersistTimerRef.current = setTimeout(() => {
                const hidden = sanitizeHiddenLoadsColumns(
                    Object.entries(next)
                        .filter(([, visible]) => !visible)
                        .map(([id]) => id as LoadsToggleableColumnId),
                );
                void saveLoadsHiddenColumns(tenantId, hidden);
            }, 450);
        },
        [syncToProfile, tenantId, userId],
    );

    useLayoutEffect(() => {
        if (!userId || !tenantId) {
            setVisibility(defaultLoadsColumnVisibility());
            return;
        }
        setVisibility(loadVisibility());
    }, [loadVisibility, tenantId, userId]);

    useEffect(() => {
        if (!syncToProfile || !userId || !tenantId || visibilityServerHydratedRef.current) {
            return;
        }
        visibilityServerHydratedRef.current = true;
        void fetchLoadsColumnWidthsProfile().then((profile) => {
            if (!profile) {
                return;
            }
            const merged = loadVisibility(profile);
            setVisibility(merged);
            writeColumnVisibilityToLocalStorage(LOADS_DISPATCH_TABLE_ID, userId, tenantId, merged);
        });
    }, [loadVisibility, syncToProfile, tenantId, userId]);

    useEffect(
        () => () => {
            if (visibilityPersistTimerRef.current) {
                clearTimeout(visibilityPersistTimerRef.current);
            }
        },
        [],
    );

    const setColumnVisible = useCallback(
        (columnId: LoadsToggleableColumnId, visible: boolean) => {
            setVisibility((current) => {
                if (current[columnId] === visible) {
                    return current;
                }
                const next = { ...current, [columnId]: visible };
                persistVisibility(next);
                return next;
            });
        },
        [persistVisibility],
    );

    const isColumnVisible = useCallback(
        (columnId: DispatchColumn) => isDispatchDataColumnVisible(columnId, visibility, role),
        [role, visibility],
    );

    const resetTableColumns = useCallback(() => {
        const defaults = defaultLoadsColumnVisibility();
        setVisibility(defaults);
        persistVisibility(defaults);
        widths.resetWidths();
    }, [persistVisibility, widths]);

    const customColumns = useMemo(() => loadsColumnVisibilityDiffersFromDefault(visibility) || widths.isCustom, [visibility, widths.isCustom]);

    return {
        ...widths,
        visibility,
        setColumnVisible,
        isColumnVisible,
        resetTableColumns,
        customColumns,
    };
}