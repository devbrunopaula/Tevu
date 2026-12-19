import ProviderComponent from '@/components/layouts/provider-component';
import { supportedLocales, type Locale } from '@/i18n';
import { isProfileLanguage, type ProfileLanguage } from '@/lib/account/settings';
import { getAccessContext } from '@/lib/auth/session';
import { DEFAULT_LAYOUT, type LayoutPreferences } from '@/lib/theme/layout';
import { COLOR_SCHEME_BOOT, usesDeviceTheme, type ThemePreference } from '@/lib/theme/preference';
import 'react-perfect-scrollbar/dist/css/styles.css';
import '../styles/tailwind.css';
import { Metadata, Viewport } from 'next';
import { Nunito } from 'next/font/google';
import { cookies, headers } from 'next/headers';

export const metadata: Metadata = {
    title: {
        template: '%s | Tevu',
        default: 'Tevu',
    },
    description: 'Manage every mile. Independent multi-tenant TMS for owner-operators and BCOs.',
    appleWebApp: {
        capable: true,
        title: 'Tevu',
        statusBarStyle: 'default',
    },
    icons: {
        icon: [
            { url: '/brand/tevu-logo/tevu-tab-icon-32.png', sizes: '32x32', type: 'image/png' },
            { url: '/brand/tevu-logo/tevu-tab-icon-192.png', sizes: '192x192', type: 'image/png' },
            { url: '/favicon.ico', sizes: 'any' },
        ],
        apple: [{ url: '/brand/tevu-logo/tevu-tab-icon-180.png', sizes: '180x180', type: 'image/png' }],
        shortcut: [{ url: '/favicon.ico' }],
    },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#ffffff' },
        { media: '(prefers-color-scheme: dark)', color: '#0e1726' },
    ],
};

function documentLocale(): Locale {
    const value = cookies().get('i18nextLng')?.value;
    return value && (supportedLocales as readonly string[]).includes(value) ? (value as Locale) : 'en';
}
const nunito = Nunito({
    weight: ['400', '500', '600', '700', '800'],
    subsets: ['latin'],
    display: 'swap',
    variable: '--font-nunito',
});

export default async function RootLayout({ children }: { children: React.ReactNode }) {
    const locale = documentLocale();
    const pathname = headers().get('x-dashve-pathname') ?? '';
    let colorScheme: 'device' | ThemePreference = 'light';
    let hideLeftNav = false;
    let language: ProfileLanguage | null = null;
    let layout: LayoutPreferences = DEFAULT_LAYOUT;
    try {
        const access = await getAccessContext();
        hideLeftNav = access.user ? access.hideLeftNav : false;
        language = access.user && isProfileLanguage(access.language) ? access.language : null;
        layout = access.layout ?? DEFAULT_LAYOUT;
        if (usesDeviceTheme(pathname) || !access.user) {
            colorScheme = 'device';
        } else {
            colorScheme = access.theme ?? 'light';
        }
    } catch {
        colorScheme = usesDeviceTheme(pathname) ? 'device' : 'light';
    }
    const initialProfileTheme = colorScheme === 'device' ? null : colorScheme;
    return (
        <html lang={locale}>
            <body className={`${nunito.variable}${colorScheme === 'dark' ? ' dark' : ''}`} data-color-scheme={colorScheme} suppressHydrationWarning>
                <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_BOOT }} />
                <ProviderComponent initialProfileTheme={initialProfileTheme} initialHideLeftNav={hideLeftNav} initialLanguage={language} initialLayout={layout}>
                    {children}
                </ProviderComponent>
            </body>
        </html>
    );
}
