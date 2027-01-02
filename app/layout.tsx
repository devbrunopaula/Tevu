import ErrorReporter from '@/components/errors/error-reporter';
import { LaunchLoader } from '@/components/layouts/launch-loader';
import { RootAccessProviders } from '@/components/layouts/root-access-providers';
import { supportedLocales, type Locale } from '@/i18n';
import { documentShellFromAccess } from '@/lib/auth/document-shell';
import { peekShellAccess } from '@/lib/auth/session';
import { APPLE_STARTUP_IMAGES } from '@/lib/pwa/ipad-startup-images';
import { COLOR_SCHEME_BOOT } from '@/lib/theme/preference';
import 'react-perfect-scrollbar/dist/css/styles.css';
import '../styles/tailwind.css';
import { Metadata, Viewport } from 'next';
import { Nunito } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import { Suspense } from 'react';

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
        startupImage: APPLE_STARTUP_IMAGES.map((image) => ({ url: image.url, media: image.media })),
    },
    icons: {
        icon: [
            { url: '/brand/tevu-logo/tevu-tab-icon-32.png?v=3', sizes: '32x32', type: 'image/png' },
            { url: '/brand/tevu-logo/tevu-tab-icon-192.png?v=3', sizes: '192x192', type: 'image/png' },
            { url: '/favicon.ico?v=3', sizes: 'any' },
        ],
        apple: [{ url: '/brand/tevu-logo/tevu-tab-icon-180.png?v=3', sizes: '180x180', type: 'image/png' }],
        shortcut: [{ url: '/favicon.ico' }],
    },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#ffffff' },
        { media: '(prefers-color-scheme: dark)', color: '#001C56' },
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
    const locale = documentLocale();
    const pathname = headers().get('x-dashve-pathname') ?? '';
    const boot = documentShellFromAccess(pathname, peekShellAccess());
    return (
        <html lang={locale}>
            <body className={`${nunito.variable}${boot.colorScheme === 'dark' ? ' dark' : ''}`} data-color-scheme={boot.colorScheme} suppressHydrationWarning>
                <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_BOOT }} />
                <ErrorReporter />
                <Suspense fallback={<LaunchLoader />}>
                    <RootAccessProviders>{children}</RootAccessProviders>
                </Suspense>
            </body>
        </html>
    );
}
