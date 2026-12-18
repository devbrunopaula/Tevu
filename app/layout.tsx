import ProviderComponent from '@/components/layouts/provider-component';
import { supportedLocales, type Locale } from '@/i18n';
import { getAccessContext } from '@/lib/auth/session';
import { COLOR_SCHEME_BOOT, usesDeviceTheme, type ThemePreference } from '@/lib/theme/preference';
import 'react-perfect-scrollbar/dist/css/styles.css';
import '../styles/tailwind.css';
import { Metadata } from 'next';
import { Nunito } from 'next/font/google';
import { cookies, headers } from 'next/headers';

export const metadata: Metadata = {
    title: {
        template: '%s | Tevu',
        default: 'Tevu',
    },
    description: 'Manage every mile. Independent multi-tenant TMS for owner-operators and BCOs.',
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

async function documentColorScheme(pathname: string): Promise<'device' | ThemePreference> {
    if (usesDeviceTheme(pathname)) {
        return 'device';
    }

    try {
        const access = await getAccessContext();
        if (!access.user) {
            return 'device';
        }
        return access.theme ?? 'light';
    } catch {
        return 'light';
    }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
    const locale = documentLocale();
    const colorScheme = await documentColorScheme(headers().get('x-dashve-pathname') ?? '');
    const initialProfileTheme = colorScheme === 'device' ? null : colorScheme;
    return (
        <html lang={locale}>
            <body className={`${nunito.variable}${colorScheme === 'dark' ? ' dark' : ''}`} data-color-scheme={colorScheme} suppressHydrationWarning>
                <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_BOOT }} />
                <ProviderComponent initialProfileTheme={initialProfileTheme}>{children}</ProviderComponent>
            </body>
        </html>
    );
}
