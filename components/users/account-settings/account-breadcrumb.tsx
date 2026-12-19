'use client';

import { useTranslation } from '@/components/i18n/use-translation';
import Link from 'next/link';

export function AccountBreadcrumb({ current }: { current: 'profile' | 'account_settings' }) {
    const { t } = useTranslation();
    return (
        <ul className="flex space-x-2 rtl:space-x-reverse">
            <li>
                <Link href="/users/profile" className="text-primary hover:underline">
                    {t('users')}
                </Link>
            </li>
            <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                <span>{t(current)}</span>
            </li>
        </ul>
    );
}
