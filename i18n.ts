const cookieObj = typeof window === 'undefined' ? require('next/headers') : require('universal-cookie');

import en from './public/locales/en.json';
import es from './public/locales/es.json';
import pt from './public/locales/pt.json';

export const supportedLocales = ['en', 'pt', 'es'] as const;
export type Locale = (typeof supportedLocales)[number];

const langObj: Record<string, Record<string, string>> = { en, es, pt };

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

export const getTranslation = () => {
    const lang = getLang();
    const data = langObj[lang || 'en'] || langObj.en;

    const t = (key: string) => {
        return data[key] ? data[key] : key;
    };

    const initLocale = (themeLocale: string) => {
        const current = getLang();
        i18n.changeLanguage(current || themeLocale);
    };

    const i18n = {
        language: lang,
        changeLanguage: (nextLang: string) => {
            const safe = supportedLocales.includes(nextLang as Locale) ? nextLang : 'en';
            const cookies = new cookieObj(null, { path: '/' });
            cookies.set('i18nextLng', safe);
        },
    };

    return { t, i18n, initLocale };
};
