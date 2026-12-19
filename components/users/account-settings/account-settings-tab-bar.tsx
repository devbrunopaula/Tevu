'use client';

import IconCreditCard from '@/components/icon/icon-credit-card';
import IconDollarSignCircle from '@/components/icon/icon-dollar-sign-circle';
import IconHome from '@/components/icon/icon-home';
import IconPhone from '@/components/icon/icon-phone';
import IconUser from '@/components/icon/icon-user';
import { useTranslation } from '@/components/i18n/use-translation';
import { visibleAccountSettingsTabs, type AccountSettingsTabId } from '@/lib/billing/subscription';
import type { AppRole } from '@/lib/auth/access';
import React from 'react';

const TAB_LABEL: Record<AccountSettingsTabId, string> = {
    home: 'account_tab_home',
    'payment-details': 'account_tab_payment_details',
    subscription: 'account_tab_subscription',
    preferences: 'account_tab_preferences',
    'danger-zone': 'account_tab_danger_zone',
};

function TabIcon({ tab }: { tab: AccountSettingsTabId }) {
    if (tab === 'home') {
        return <IconHome />;
    }
    if (tab === 'payment-details') {
        return <IconDollarSignCircle />;
    }
    if (tab === 'subscription') {
        return <IconCreditCard className="h-5 w-5" />;
    }
    if (tab === 'preferences') {
        return <IconUser className="h-5 w-5" />;
    }
    return <IconPhone />;
}

export function AccountSettingsTabBar({ role, active, onSelect }: { role: AppRole; active: string; onSelect: (tab: AccountSettingsTabId) => void }) {
    const { t } = useTranslation();
    return (
        <ul className="mb-5 overflow-y-auto whitespace-nowrap border-b border-[#ebedf2] font-semibold dark:border-[#191e3a] sm:flex">
            {visibleAccountSettingsTabs(role).map((tab) => (
                <li key={tab} className="inline-block">
                    <button
                        type="button"
                        onClick={() => onSelect(tab)}
                        className={`flex gap-2 border-b border-transparent p-4 hover:border-primary hover:text-primary ${active === tab ? '!border-primary text-primary' : ''}`}
                    >
                        <TabIcon tab={tab} />
                        {t(TAB_LABEL[tab])}
                    </button>
                </li>
            ))}
        </ul>
    );
}
