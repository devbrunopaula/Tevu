'use client';

import { useTranslation } from '@/components/i18n/use-translation';
import { ReactNode } from 'react';

const CARD_BORDER = 'border border-[#ebedf2] dark:border-[#191e3a]';

export function securityCardClassName(extra = '') {
    return `panel ${CARD_BORDER} ${extra}`.trim();
}

export function SecurityCardHeader({
    eyebrowKey,
    titleKey,
    descriptionKey,
    badge,
    action,
}: {
    eyebrowKey: string;
    titleKey: string;
    descriptionKey: string;
    badge?: ReactNode;
    action?: ReactNode;
}) {
    const { t } = useTranslation();
    return (
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-white-dark">{t(eyebrowKey)}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                    <h6 className="text-lg font-bold text-black dark:text-white-light">{t(titleKey)}</h6>
                    {badge}
                </div>
                <p className="mt-2 text-sm text-white-dark">{t(descriptionKey)}</p>
            </div>
            {action ? <div className="shrink-0">{action}</div> : null}
        </div>
    );
}