'use client';

import IconShield from '@/components/icon/icon-shield';
import { useTranslation } from '@/components/i18n/use-translation';
import { SecurityCardHeader, securityCardClassName } from '@/components/users/account-settings/security-card-header';

export function TwoFactorCard() {
    const { t } = useTranslation();
    return (
        <section className={securityCardClassName()}>
            <SecurityCardHeader
                eyebrowKey="security_2fa_eyebrow"
                titleKey="security_2fa_title"
                descriptionKey="security_2fa_description"
                badge={<span className="rounded bg-primary/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">{t('security_coming_soon')}</span>}
            />
            <div className="flex flex-col gap-3 rounded-md border border-[#ebedf2] p-4 opacity-70 dark:border-[#191e3a] sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#ebedf2] text-white-dark dark:bg-[#1b2e4b]">
                        <IconShield className="h-5 w-5" />
                    </span>
                    <div>
                        <p className="font-semibold text-black dark:text-white-light">{t('security_2fa_toggle_label')}</p>
                        <p className="text-sm text-white-dark">{t('security_2fa_toggle_hint')}</p>
                    </div>
                </div>
                <label className="relative h-6 w-12 shrink-0" aria-hidden="true">
                    <input type="checkbox" className="custom_switch peer absolute z-10 h-full w-full cursor-not-allowed opacity-0" checked={false} disabled />
                    <span className="block h-full cursor-not-allowed rounded-full bg-[#ebedf2] before:absolute before:bottom-1 before:left-1 before:h-4 before:w-4 before:rounded-full before:bg-white before:transition-all before:duration-300 dark:bg-dark dark:before:bg-white-dark"></span>
                </label>
            </div>
        </section>
    );
}