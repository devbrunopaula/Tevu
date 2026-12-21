import type { NavigationPosition } from '@/lib/theme/layout';

export const AUTO_CLOSE_NAVIGATION: NavigationPosition = 'auto-close';

export function isAutoCloseNavigation(menu: string | null | undefined): boolean {
    return menu === AUTO_CLOSE_NAVIGATION;
}

export function isCollapsibleVerticalShell(menu: string | null | undefined): boolean {
    return menu === 'collapsible-vertical' || isAutoCloseNavigation(menu);
}

/** CSS shell class on .main-section (Vristo layout family). */
export function shellMenuClass(menu: string): string {
    if (menu === 'auto-close' || menu === 'collapsible-vertical') {
        return 'collapsible-vertical';
    }
    return menu;
}