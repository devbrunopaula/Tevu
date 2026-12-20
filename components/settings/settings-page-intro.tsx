'use client';

import { useTranslation } from '@/components/i18n/use-translation';
import Link from 'next/link';

export function SettingsPageIntro({ current, title, description }: { current: string; title?: string; description?: string }) {
    const { t } = useTranslation();
    return (
        <div className="mb-5">
            <ul className="flex space-x-2 rtl:space-x-reverse">
                <li>
                    <Link href="/settings/account" className="text-primary hover:underline">
                        {t('settings')}
                    </Link>
                </li>
                <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                    <span>{current}</span>
                </li>
            </ul>
            {title ? <h1 className="mt-4 text-[32px] font-bold leading-tight text-black dark:text-white-light">{title}</h1> : null}
            {description ? <p className="mt-2 max-w-3xl text-white-dark">{description}</p> : null}
        </div>
    );
}
