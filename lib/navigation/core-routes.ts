/** Signed-in routes that should be warm before the first click. */
export const CORE_SIGNED_IN_ROUTES = ['/', '/apps/chat', '/apps/mailbox', '/loads'] as const;

export type CoreSignedInRoute = (typeof CORE_SIGNED_IN_ROUTES)[number];

export function isCoreSignedInRoute(href: string): href is CoreSignedInRoute {
    return (CORE_SIGNED_IN_ROUTES as readonly string[]).includes(href);
}
