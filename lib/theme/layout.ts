import { clampSidebarIdleSeconds } from '@/lib/navigation/sidebar-idle';

export const NAVIGATION_POSITIONS = ['vertical', 'horizontal', 'collapsible-vertical', 'auto-close'] as const;
export const LAYOUT_STYLES = ['full', 'boxed-layout'] as const;
export const DIRECTIONS = ['ltr', 'rtl'] as const;
export const NAVBAR_TYPES = ['navbar-sticky', 'navbar-floating', 'navbar-static'] as const;
export const ROUTER_TRANSITIONS = ['', 'animate__fadeIn', 'animate__fadeInDown', 'animate__fadeInUp', 'animate__fadeInLeft', 'animate__fadeInRight', 'animate__slideInDown', 'animate__slideInLeft', 'animate__slideInRight', 'animate__zoomIn'] as const;

export type NavigationPosition = (typeof NAVIGATION_POSITIONS)[number];
export type LayoutStyle = (typeof LAYOUT_STYLES)[number];
export type LayoutDirection = (typeof DIRECTIONS)[number];
export type NavbarType = (typeof NAVBAR_TYPES)[number];
export type RouterTransition = (typeof ROUTER_TRANSITIONS)[number];

export type LayoutPreferences = {
    navigationPosition: NavigationPosition;
    layoutStyle: LayoutStyle;
    direction: LayoutDirection;
    navbarType: NavbarType;
    routerTransition: RouterTransition;
    sidebarIdleSeconds: number;
};

export const DEFAULT_LAYOUT: LayoutPreferences = {
    navigationPosition: 'auto-close',
    layoutStyle: 'full',
    direction: 'ltr',
    navbarType: 'navbar-sticky',
    routerTransition: 'animate__fadeIn',
    sidebarIdleSeconds: 60,
};

export const NAVIGATION_OPTIONS: ReadonlyArray<{ value: NavigationPosition; label: string }> = [
    { value: 'vertical', label: 'Vertical' },
    { value: 'horizontal', label: 'Horizontal' },
    { value: 'collapsible-vertical', label: 'Collapsible' },
    { value: 'auto-close', label: 'Auto-Close' },
];

export const LAYOUT_STYLE_OPTIONS: ReadonlyArray<{ value: LayoutStyle; label: string }> = [
    { value: 'full', label: 'Full' },
    { value: 'boxed-layout', label: 'Box' },
];

export const DIRECTION_OPTIONS: ReadonlyArray<{ value: LayoutDirection; label: string }> = [
    { value: 'ltr', label: 'LTR' },
    { value: 'rtl', label: 'RTL' },
];

export const NAVBAR_OPTIONS: ReadonlyArray<{ value: NavbarType; label: string }> = [
    { value: 'navbar-sticky', label: 'Sticky' },
    { value: 'navbar-floating', label: 'Floating' },
    { value: 'navbar-static', label: 'Static' },
];

export const ROUTER_TRANSITION_OPTIONS: ReadonlyArray<{ value: RouterTransition; label: string }> = [
    { value: '', label: 'None' },
    { value: 'animate__fadeIn', label: 'Fade' },
    { value: 'animate__fadeInDown', label: 'Fade Down' },
    { value: 'animate__fadeInUp', label: 'Fade Up' },
    { value: 'animate__fadeInLeft', label: 'Fade Left' },
    { value: 'animate__fadeInRight', label: 'Fade Right' },
    { value: 'animate__slideInDown', label: 'Slide Down' },
    { value: 'animate__slideInLeft', label: 'Slide Left' },
    { value: 'animate__slideInRight', label: 'Slide Right' },
    { value: 'animate__zoomIn', label: 'Zoom In' },
];

function oneOf<T extends string>(values: readonly T[], value: unknown): value is T {
    return typeof value === 'string' && (values as readonly string[]).includes(value);
}

export function isNavigationPosition(value: unknown): value is NavigationPosition {
    return oneOf(NAVIGATION_POSITIONS, value);
}

export function isLayoutStyle(value: unknown): value is LayoutStyle {
    return oneOf(LAYOUT_STYLES, value);
}

export function isLayoutDirection(value: unknown): value is LayoutDirection {
    return oneOf(DIRECTIONS, value);
}

export function isNavbarType(value: unknown): value is NavbarType {
    return oneOf(NAVBAR_TYPES, value);
}

export function isRouterTransition(value: unknown): value is RouterTransition {
    return oneOf(ROUTER_TRANSITIONS, value);
}

type LayoutSource = {
    navigationPosition?: string | null;
    navigation_position?: string | null;
    layoutStyle?: string | null;
    layout_style?: string | null;
    direction?: string | null;
    navbarType?: string | null;
    navbar_type?: string | null;
    routerTransition?: string | null;
    router_transition?: string | null;
    sidebarIdleSeconds?: number | null;
    sidebar_idle_seconds?: number | null;
};

export function layoutFromRow(row: LayoutSource | null | undefined): LayoutPreferences {
    const navigation = row?.navigationPosition ?? row?.navigation_position;
    const layout = row?.layoutStyle ?? row?.layout_style;
    const navbar = row?.navbarType ?? row?.navbar_type;
    const transition = row?.routerTransition ?? row?.router_transition;
    const idleRaw = row?.sidebarIdleSeconds ?? row?.sidebar_idle_seconds;
    return {
        navigationPosition: isNavigationPosition(navigation) ? navigation : DEFAULT_LAYOUT.navigationPosition,
        layoutStyle: isLayoutStyle(layout) ? layout : DEFAULT_LAYOUT.layoutStyle,
        direction: isLayoutDirection(row?.direction) ? row.direction : DEFAULT_LAYOUT.direction,
        navbarType: isNavbarType(navbar) ? navbar : DEFAULT_LAYOUT.navbarType,
        routerTransition: isRouterTransition(transition) ? transition : DEFAULT_LAYOUT.routerTransition,
        sidebarIdleSeconds: clampSidebarIdleSeconds(idleRaw ?? DEFAULT_LAYOUT.sidebarIdleSeconds),
    };
}
