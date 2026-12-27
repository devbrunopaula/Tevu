'use client';

import { getLocale, setLocale, subscribeLocale, translate, type TranslateVars } from '@/i18n';
import { useSyncExternalStore } from 'react';

export function useTranslation() {
    const locale = useSyncExternalStore(subscribeLocale, getLocale, getLocale);
    const t = (key: string, vars?: TranslateVars) => translate(locale, key, vars);
    return { t, locale, setLocale };
}
