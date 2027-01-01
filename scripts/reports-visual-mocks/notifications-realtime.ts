export async function loadNotificationFeed() {
    return { items: [], unreadCount: 0, userId: null, tenantId: null };
}

export function attachTopbarNoticesRealtime() {
    return () => {};
}
