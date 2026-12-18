'use client';

import { getLocale, setLocale, subscribeLocale, translate } from '@/i18n';
import { useSyncExternalStore } from 'react';

export function useTranslation() {
    const locale = useSyncExternalStore(subscribeLocale, getLocale, getLocale);
    const t = (key: string) => translate(locale, key);
    return { t, locale, setLocale };
}
