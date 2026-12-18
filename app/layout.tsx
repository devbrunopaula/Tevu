import ProviderComponent from '@/components/layouts/provider-component';
import 'react-perfect-scrollbar/dist/css/styles.css';
import '../styles/tailwind.css';
import { Metadata } from 'next';
import { Nunito } from 'next/font/google';

export const metadata: Metadata = {
    title: {
        template: '%s | Dashve — Multi-Tenant TMS',
        default: 'Dashve — Multi-Tenant TMS',
    },
    description: 'Dashve — built for Landstar BCOs. Independent multi-tenant TMS for owner-operators and BCOs.',
    icons: {
        icon: [
            { url: '/favicon.ico', sizes: 'any' },
            { url: '/brand/tevu-logo/tevu-favicon-dark-16.png', sizes: '16x16', type: 'image/png' },
            { url: '/brand/tevu-logo/tevu-favicon-dark-32.png', sizes: '32x32', type: 'image/png' },
            { url: '/brand/tevu-logo/tevu-favicon-dark-48.png', sizes: '48x48', type: 'image/png' },
            { url: '/brand/tevu-logo/tevu-favicon-dark-64.png', sizes: '64x64', type: 'image/png' },
            { url: '/brand/tevu-logo/tevu-favicon-dark-192.png', sizes: '192x192', type: 'image/png' },
        ],
        apple: [{ url: '/brand/tevu-logo/tevu-apple-touch-icon-light-180.png', sizes: '180x180', type: 'image/png' }],
    },
};
const nunito = Nunito({
    weight: ['400', '500', '600', '700', '800'],
    subsets: ['latin'],
    display: 'swap',
    variable: '--font-nunito',
});

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en">
            <body className={nunito.variable}>
                <ProviderComponent>{children}</ProviderComponent>
            </body>
        </html>
    );
}
