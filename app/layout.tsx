import '@/styles/tailwind.css';
import type { Metadata } from 'next';
import { Nunito } from 'next/font/google';

export const metadata: Metadata = {
    title: {
        template: '%s | Tevu',
        default: 'Tevu',
    },
    description: 'Tevu Inc. developer documentation for the Tevu Public API.',
};

const nunito = Nunito({
    weight: ['400', '500', '600', '700', '800'],
    subsets: ['latin'],
    display: 'swap',
    variable: '--font-nunito',
});

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" className={nunito.variable}>
            <body>{children}</body>
        </html>
    );
}