const cookieObj = typeof window === 'undefined' ? require('next/headers') : require('universal-cookie');

import en from './public/locales/en.json';
import es from './public/locales/es.json';
import pt from './public/locales/pt.json';

export const supportedLocales = ['en', 'pt', 'es'] as const;
export type Locale = (typeof supportedLocales)[number];

const langObj: Record<string, Record<string, string>> = { en, es, pt };
const localeListeners = new Set<() => void>();
let memoryLocale: Locale | null = null;

export type TranslateVars = Record<string, string | number>;

const asLocale = (lang: string | null | undefined): Locale | null => {
    return typeof lang === 'string' && (supportedLocales as readonly string[]).includes(lang) ? (lang as Locale) : null;
};

const readCookieLocale = (): string | null => {
    try {
        if (typeof window !== 'undefined') {
            const cookies = new cookieObj(null, { path: '/' });
            const lang = cookies.get('i18nextLng');
            return typeof lang === 'string' ? lang : null;
        }
        const cookies = cookieObj.cookies();
        const lang = cookies.get('i18nextLng')?.value;
        return typeof lang === 'string' ? lang : null;
    } catch {
        return null;
    }
};

const getLang = () => asLocale(readCookieLocale()) ?? memoryLocale;

export const getLocale = (): Locale => getLang() ?? 'en';

export const translate = (locale: string, key: string, vars?: TranslateVars) => {
    const data = langObj[locale] || langObj.en;
    let text = data[key] || langObj.en[key] || key;
    if (!vars) {
        return text;
    }
    return text.replace(/\{(\w+)\}/g, (match, name: string) => {
        const value = vars[name];
        return value === undefined ? match : String(value);
    });
};

export const subscribeLocale = (listener: () => void) => {
    localeListeners.add(listener);
    return () => {
        localeListeners.delete(listener);
    };
};

export const setLocale = (nextLang: string) => {
    const safe = asLocale(nextLang) ?? 'en';
    if (typeof window !== 'undefined') {
        const cookies = new cookieObj(null, { path: '/' });
        cookies.set('i18nextLng', safe, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
        document.documentElement.lang = safe;
    } else {
        memoryLocale = safe;
    }
    localeListeners.forEach((listener) => listener());
};

export const getTranslation = () => {
    const lang = getLocale();

    const t = (key: string, vars?: TranslateVars) => translate(lang, key, vars);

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
