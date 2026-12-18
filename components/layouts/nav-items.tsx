import IconBox from '@/components/icon/icon-box';
import IconCashBanknotes from '@/components/icon/icon-cash-banknotes';
import IconDroplet from '@/components/icon/icon-droplet';
import IconNotes from '@/components/icon/icon-notes';
import IconSettings from '@/components/icon/icon-settings';
import IconUser from '@/components/icon/icon-user';
import IconUsers from '@/components/icon/icon-users';
import IconWheel from '@/components/icon/icon-wheel';
import IconMenuCharts from '@/components/icon/menu/icon-menu-charts';
import IconMenuDashboard from '@/components/icon/menu/icon-menu-dashboard';
import { ComponentType } from 'react';

export type NavItem = {
    href: string;
    key: string;
    Icon: ComponentType<{ className?: string }>;
};

export const navItems: NavItem[] = [
    { href: '/', key: 'dashboard', Icon: IconMenuDashboard },
    { href: '/analytics', key: 'analytics', Icon: IconMenuCharts },
    { href: '/loads', key: 'loads', Icon: IconBox },
    { href: '/fuel', key: 'fuel_ifta', Icon: IconDroplet },
    { href: '/maintenance', key: 'maintenance', Icon: IconWheel },
    { href: '/settlements', key: 'settlements', Icon: IconCashBanknotes },
    { href: '/settings', key: 'settings', Icon: IconSettings },
    { href: '/bco-driver-test', key: 'role_test', Icon: IconNotes },
    { href: '/admin', key: 'admin', Icon: IconUsers },
    { href: '/onboarding', key: 'onboarding', Icon: IconUser },
];
