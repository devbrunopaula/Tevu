const cookieObj = typeof window === 'undefined' ? require('next/headers') : require('universal-cookie');

import en from './public/locales/en.json';
import es from './public/locales/es.json';
import pt from './public/locales/pt.json';

export const supportedLocales = ['en', 'pt', 'es'] as const;
export type Locale = (typeof supportedLocales)[number];

const langObj: Record<string, Record<string, string>> = { en, es, pt };
const localeListeners = new Set<() => void>();

const getLang = () => {
    let lang = null;
    if (typeof window !== 'undefined') {
        const cookies = new cookieObj(null, { path: '/' });
        lang = cookies.get('i18nextLng');
    } else {
        const cookies = cookieObj.cookies();
        lang = cookies.get('i18nextLng')?.value;
    }
    return typeof lang === 'string' && (supportedLocales as readonly string[]).includes(lang) ? (lang as Locale) : null;
};

export const getLocale = (): Locale => getLang() ?? 'en';

export const translate = (locale: string, key: string) => {
    const data = langObj[locale] || langObj.en;
    return data[key] || langObj.en[key] || key;
};

export const subscribeLocale = (listener: () => void) => {
    localeListeners.add(listener);
    return () => {
        localeListeners.delete(listener);
    };
};

export const setLocale = (nextLang: string) => {
    const safe = (supportedLocales as readonly string[]).includes(nextLang) ? nextLang : 'en';
    if (typeof window !== 'undefined') {
        const cookies = new cookieObj(null, { path: '/' });
        cookies.set('i18nextLng', safe, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
        document.documentElement.lang = safe;
        localeListeners.forEach((listener) => listener());
    }
};

export const getTranslation = () => {
    const lang = getLocale();

    const t = (key: string) => translate(lang, key);

    const initLocale = (themeLocale: string) => {
        const current = getLang();
        setLocale(current || themeLocale);
    };

    const i18n = {
        language: lang,
        changeLanguage: (nextLang: string) => {
            setLocale(nextLang);
        },
    };

    return { t, i18n, initLocale };
};
