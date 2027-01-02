'use client';

import IconBriefcase from '@/components/icon/icon-briefcase';
import IconClipboardText from '@/components/icon/icon-clipboard-text';
import IconCreditCard from '@/components/icon/icon-credit-card';
import IconDollarSignCircle from '@/components/icon/icon-dollar-sign-circle';
import IconHome from '@/components/icon/icon-home';
import IconShield from '@/components/icon/icon-shield';
import IconUser from '@/components/icon/icon-user';
import { useTranslation } from '@/components/i18n/use-translation';
import { visibleAccountSettingsTabs, type AccountSettingsTabId } from '@/lib/billing/subscription';
import type { AppRole } from '@/lib/auth/access';
import React from 'react';

const TAB_LABEL: Record<AccountSettingsTabId, string> = {
    personal: 'account_tab_personal',
    company: 'account_tab_company',
    'payment-details': 'account_tab_payment_details',
    subscription: 'account_tab_subscription',
    preferences: 'account_tab_preferences',
    'audit-log': 'account_tab_audit_log',
    security: 'account_tab_security',
};

const tabIconClass = 'h-5 w-5 shrink-0';

function TabIcon({ tab }: { tab: AccountSettingsTabId }) {
    if (tab === 'personal') {
        return <IconHome className={tabIconClass} />;
    }
    if (tab === 'company') {
        return <IconBriefcase className={tabIconClass} />;
    }
    if (tab === 'payment-details') {
        return <IconDollarSignCircle className={tabIconClass} />;
    }
    if (tab === 'subscription') {
        return <IconCreditCard className={tabIconClass} />;
    }
    if (tab === 'preferences') {
        return <IconUser className={tabIconClass} />;
    }
    if (tab === 'audit-log') {
        return <IconClipboardText className={tabIconClass} />;
    }
    return <IconShield className={tabIconClass} />;
}

export function AccountSettingsTabBar({ role, active, onSelect }: { role: AppRole; active: string; onSelect: (tab: AccountSettingsTabId) => void }) {
    const { t } = useTranslation();
    return (
        <ul className="mb-6 flex w-full min-w-0 max-w-full flex-nowrap overflow-x-auto lg:mb-8 overflow-y-hidden overscroll-x-contain border-b border-[#ebedf2] font-semibold dark:border-[#191e3a]">
            {visibleAccountSettingsTabs(role).map((tab) => (
                <li key={tab} className="shrink-0">
                    <button
                        type="button"
                        onClick={() => onSelect(tab)}
                        className={`btn-touch-tab flex shrink-0 items-center gap-2 whitespace-nowrap border-b border-transparent p-4 ${active === tab ? '!border-primary text-primary' : ''}`}
                    >
                        <TabIcon tab={tab} />
                        {t(TAB_LABEL[tab])}
                    </button>
                </li>
            ))}
        </ul>
    );
}