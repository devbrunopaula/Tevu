export const SETUP_CHECKLIST_ITEMS = ['company_address', 'mc_dot', 'truck_equipment', 'notifications'] as const;

export type SetupChecklistItem = (typeof SETUP_CHECKLIST_ITEMS)[number];

export const SETUP_CHECKLIST_LABELS: Record<SetupChecklistItem, string> = {
    company_address: 'Add your company address',
    mc_dot: 'Add MC/DOT numbers',
    truck_equipment: 'Add trucks & equipment',
    notifications: 'Turn on notifications',
};

/** Deep-link query for the dashboard setup wizard (first incomplete item). */
export function setupChecklistItemHref(item: SetupChecklistItem): string {
    switch (item) {
        case 'company_address':
        case 'mc_dot':
            return '/?setup=company';
        case 'truck_equipment':
            return '/?setup=truck';
        case 'notifications':
            return '/?setup=notifications';
        default:
            return '/?setup=checklist';
    }
}

export function humanizePendingItems(items: readonly string[]): string[] {
    return items
        .filter((item): item is SetupChecklistItem => SETUP_CHECKLIST_ITEMS.includes(item as SetupChecklistItem))
        .map((item) => SETUP_CHECKLIST_LABELS[item]);
}

export function firstPendingChecklistHref(pendingItems: readonly string[]): string {
    const ordered = SETUP_CHECKLIST_ITEMS.filter((item) => pendingItems.includes(item));
    const first = ordered[0];
    return first ? setupChecklistItemHref(first) : '/?setup=checklist';
}

export type SetupChecklistStepLink = {
    item: SetupChecklistItem;
    label: string;
    href: string;
};

export function orderedPendingChecklistSteps(pendingItems: readonly string[]): SetupChecklistStepLink[] {
    return SETUP_CHECKLIST_ITEMS.filter((item) => pendingItems.includes(item)).map((item) => ({
        item,
        label: SETUP_CHECKLIST_LABELS[item],
        href: setupChecklistItemHref(item),
    }));
}