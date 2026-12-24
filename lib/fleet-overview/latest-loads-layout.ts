export const LATEST_LOADS_COMPACT_WIDTH_PX = 640;
export const LATEST_LOADS_ROUTE_HIDE_WIDTH_PX = 500;

export const LATEST_LOADS_OPTIONAL_COLUMN_IDS = ['loadedMiles', 'grossCents', 'rpm', 'truckLabel', 'driverName'] as const;

const OPTIONAL_COLUMN_IDS = new Set<string>(LATEST_LOADS_OPTIONAL_COLUMN_IDS);

/** Readable floors so headers and compact delivery dates stay fully visible. */
export const LATEST_LOADS_READABLE_WIDTHS: Record<string, number> = {
    loadNumber: 116,
    route: 108,
    status: 100,
    agent: 72,
    deliveryLabel: 156,
    loadedMiles: 72,
    grossCents: 80,
    rpm: 76,
    truckLabel: 76,
    driverName: 72,
};

const COMPACT_DELIVERY_WIDTH_PX = 118;

export function latestLoadsResponsiveColumnIds(
    selectedIds: readonly string[],
    containerWidth: number,
    usingDefaultColumns: boolean,
): string[] {
    if (!usingDefaultColumns || containerWidth <= 0) {
        return [...selectedIds];
    }
    return selectedIds.filter((id) => {
        if (containerWidth < LATEST_LOADS_COMPACT_WIDTH_PX && OPTIONAL_COLUMN_IDS.has(id)) {
            return false;
        }
        if (containerWidth <= LATEST_LOADS_ROUTE_HIDE_WIDTH_PX && id === 'route') {
            return false;
        }
        return true;
    });
}

export function compactDeliveryLabel(label: string): string {
    return label.replace(/,\s*\d{4}/, '');
}

export function latestLoadsDeliveryLabel(label: string, containerWidth: number): string {
    if (containerWidth > 0 && containerWidth < LATEST_LOADS_COMPACT_WIDTH_PX) {
        return compactDeliveryLabel(label);
    }
    return label;
}

function readableWidth(id: string, containerWidth: number): number {
    if (id === 'deliveryLabel' && containerWidth > 0 && containerWidth < LATEST_LOADS_COMPACT_WIDTH_PX) {
        return COMPACT_DELIVERY_WIDTH_PX;
    }
    return LATEST_LOADS_READABLE_WIDTHS[id] ?? 72;
}

function normalizeToContainer(widths: Record<string, number>, columnIds: readonly string[], containerWidth: number): Record<string, number> {
    const next = { ...widths };
    const sum = columnIds.reduce((total, id) => total + (next[id] ?? 0), 0);
    const drift = containerWidth - sum;
    if (drift === 0 || columnIds.length === 0) {
        return next;
    }
    const lastId = columnIds[columnIds.length - 1];
    next[lastId] = Math.max(40, (next[lastId] ?? 0) + drift);
    return next;
}

/** Fit default Latest Loads columns to the measured container without dropping reserved width for hidden columns. */
export function allocateLatestLoadsColumnWidths(
    containerWidth: number,
    columnIds: readonly string[],
    preferred: Record<string, number>,
): Record<string, number> {
    if (columnIds.length === 0) {
        return {};
    }
    if (containerWidth <= 0) {
        const fallback: Record<string, number> = {};
        for (const id of columnIds) {
            fallback[id] = preferred[id] ?? readableWidth(id, containerWidth);
        }
        return fallback;
    }

    const floors = columnIds.map((id) => readableWidth(id, containerWidth));
    const floorSum = floors.reduce((total, width) => total + width, 0);
    const next: Record<string, number> = {};

    if (floorSum >= containerWidth) {
        const ratio = containerWidth / floorSum;
        columnIds.forEach((id, index) => {
            next[id] = Math.max(40, Math.round(floors[index] * ratio));
        });
        return normalizeToContainer(next, columnIds, containerWidth);
    }

    columnIds.forEach((id, index) => {
        next[id] = floors[index];
    });

    let leftover = containerWidth - floorSum;
    const growOrder = ['route', 'deliveryLabel', 'loadNumber', 'status', 'agent', ...columnIds];
    const seen = new Set<string>();
    for (const id of growOrder) {
        if (leftover <= 0) {
            break;
        }
        if (seen.has(id) || next[id] == null) {
            continue;
        }
        seen.add(id);
        const preferredWidth = Math.max(preferred[id] ?? next[id], next[id]);
        const room = Math.max(0, preferredWidth - next[id]);
        const give = id === 'route' ? leftover : Math.min(leftover, Math.max(room, Math.round(leftover / 3)));
        next[id] += give;
        leftover -= give;
    }
    if (leftover > 0) {
        const sink = columnIds.includes('route') ? 'route' : columnIds[columnIds.length - 1];
        next[sink] += leftover;
    }
    return normalizeToContainer(next, columnIds, containerWidth);
}
