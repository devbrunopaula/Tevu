'use client';

import SignOutButton from '@/components/auth/sign-out-button';
import IconInfoCircle from '@/components/icon/icon-info-circle';
import { useTranslation } from '@/components/i18n/use-translation';
import { SecurityCardHeader, securityCardClassName } from '@/components/users/account-settings/security-card-header';
import { sessionDeviceSubtitle, sessionDeviceTitle } from '@/lib/auth/session-device';
import { isStandaloneDisplay } from '@/lib/push/browser';
import { useEffect, useState } from 'react';

function SessionDeviceIcon() {
    return (
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <rect x="7" y="3" width="10" height="18" rx="2" stroke="currentColor" strokeWidth="1.7" />
                <path d="M11 18h2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
        </span>
    );
}

export function ActiveSessionCard() {
    const { t } = useTranslation();
    const [title, setTitle] = useState('');
    const [subtitle, setSubtitle] = useState('');

    useEffect(() => {
        const agent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
        const standalone = isStandaloneDisplay();
        setTitle(sessionDeviceTitle(agent, standalone));
        setSubtitle(sessionDeviceSubtitle(agent, standalone));
    }, []);

    return (
        <section className={securityCardClassName()}>
            <SecurityCardHeader eyebrowKey="security_active_session_eyebrow" titleKey="security_active_session_title" descriptionKey="security_active_session_description" />
            <div className="flex flex-col gap-3 rounded-md border border-[#ebedf2] p-4 dark:border-[#191e3a] sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                    <SessionDeviceIcon />
                    <div>
                        <p className="font-semibold text-black dark:text-white-light">{title || '—'}</p>
                        <p className="text-sm text-white-dark">{subtitle || t('security_session_current')}</p>
                    </div>
                </div>
                <span className="inline-flex w-fit items-center rounded bg-success/15 px-2.5 py-1 text-xs font-bold text-success">{t('security_session_active_badge')}</span>
            </div>
            <div className="mt-4 flex items-start gap-3 rounded-md bg-primary/10 px-4 py-3">
                <IconInfoCircle className="mt-0.5 h-[18px] w-[18px] shrink-0 text-primary" />
                <p className="text-sm text-black dark:text-white-light">{t('security_single_session_notice')}</p>
            </div>
            <div className="mt-6 flex justify-end">
                <SignOutButton
                    labelKey="security_sign_out_device"
                    className="btn btn-outline-primary inline-flex w-full items-center justify-center gap-2 sm:w-auto"
                    iconClassName="h-4 w-4 shrink-0"
                />
            </div>
        </section>
    );
}