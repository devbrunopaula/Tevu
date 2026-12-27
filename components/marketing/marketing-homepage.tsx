import { TevuLockupOnLight } from '@/components/brand/tevu-mark';
import IconChartSquare from '@/components/icon/icon-chart-square';
import IconClipboardText from '@/components/icon/icon-clipboard-text';
import IconCpuBolt from '@/components/icon/icon-cpu-bolt';
import IconDollarSign from '@/components/icon/icon-dollar-sign';
import IconGlobe from '@/components/icon/icon-globe';
import IconMail from '@/components/icon/icon-mail';
import IconShield from '@/components/icon/icon-shield';
import IconTruck from '@/components/icon/icon-truck';
import { MarketingProductShowcase } from '@/components/marketing/marketing-product-showcase';
import { TEVU_ENTITY_DESCRIPTION } from '@/lib/seo/site';
import Link from 'next/link';
import type { ComponentType } from 'react';

const FEATURES: Array<{ title: string; body: string; Icon: ComponentType<{ className?: string }> }> = [
    {
        title: 'Profit Dashboard',
        body: 'Fleet overview with live KPIs so owners and dispatchers see margin and utilization at a glance.',
        Icon: IconChartSquare,
    },
    {
        title: 'Rate & cost per mile',
        body: 'Track lane-level revenue against your cost profiles to know which freight actually pays.',
        Icon: IconDollarSign,
    },
    {
        title: 'U.S. profit map',
        body: 'Visualize load profitability across states and regions on an interactive U.S. map.',
        Icon: IconGlobe,
    },
    {
        title: 'Loads & rate confirmations',
        body: 'Import rate confirmation PDFs, build loads, and keep dispatch data in one workspace.',
        Icon: IconTruck,
    },
    {
        title: 'Billing, reports & history',
        body: 'Invoice-ready billing views, operational reports, and searchable load history.',
        Icon: IconClipboardText,
    },
    {
        title: 'Mailbox',
        body: 'Carrier mailbox for operational email without leaving the TMS.',
        Icon: IconMail,
    },
    {
        title: 'Multi-tenant isolation',
        body: 'PostgreSQL row-level security keeps each carrier’s data isolated in the cloud.',
        Icon: IconShield,
    },
    {
        title: 'Bruno AI',
        body: 'Screen-aware in-app workflow guidance that helps your team complete tasks in Tevu.',
        Icon: IconCpuBolt,
    },
];

const HEADER_NAV = [
    { href: '#', label: 'Home', active: true },
    { href: '#features', label: 'Features', active: false },
    { href: '#showcase', label: 'Freight Intel', active: false },
    { href: '#bruno-ai', label: 'Bruno AI', active: false },
] as const;

export function MarketingHomepage() {
    return (
        <div className="flex min-h-dvh flex-col overflow-x-hidden bg-white text-[#001C56]">
            <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
                    <Link href="/" className="inline-flex shrink-0 items-center" aria-label="Tevu home">
                        <TevuLockupOnLight className="h-9 w-auto max-w-[min(100%,200px)]" />
                    </Link>
                    <nav className="hidden items-center md:flex" aria-label="Sections">
                        <div className="flex items-center rounded-full bg-slate-100/90 p-1">
                            {HEADER_NAV.map((item) => (
                                <a
                                    key={item.label}
                                    href={item.href}
                                    className={
                                        item.active
                                            ? 'rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#001C56] shadow-sm shadow-slate-200/80'
                                            : 'rounded-full px-4 py-2 text-sm font-medium text-slate-600 transition hover:text-[#001C56]'
                                    }
                                >
                                    {item.label}
                                </a>
                            ))}
                        </div>
                    </nav>
                    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                        <Link
                            href="/auth/signup"
                            className="rounded-full border border-[#2889FE]/60 bg-white px-4 py-2 text-sm font-semibold text-[#001C56] transition hover:border-[#2889FE] hover:bg-[#2889FE]/5"
                        >
                            Start Free Trial
                        </Link>
                        <Link
                            href="/auth/login"
                            className="rounded-full bg-[#001C56] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#002875]"
                        >
                            Sign In
                        </Link>
                    </div>
                </div>
            </header>

            <main className="flex-1">
                <section className="mx-auto max-w-6xl px-4 pb-4 pt-10 text-center sm:px-6 sm:pt-14 lg:px-8 lg:pt-16">
                    <p className="mx-auto inline-flex rounded-full border border-[#2889FE]/20 bg-[#2889FE]/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-[#2889FE]">
                        Manage every mile · Multi-tenant Cloud TMS
                    </p>
                    <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-extrabold tracking-tight text-[#001C56] sm:text-5xl lg:text-6xl">
                        Trucking TMS Built For <span className="text-[#2889FE]">Profit</span> On Every Mile
                    </h1>
                    <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">{TEVU_ENTITY_DESCRIPTION}</p>
                    <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                        <Link
                            href="/auth/signup"
                            className="rounded-full bg-[#001C56] px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#001C56]/15 transition hover:bg-[#002875]"
                        >
                            Start Free Trial
                        </Link>
                        <Link
                            href="/auth/login"
                            className="rounded-full border border-slate-200 bg-white px-7 py-3.5 text-sm font-semibold text-[#001C56] transition hover:border-[#2889FE]"
                        >
                            Sign In
                        </Link>
                    </div>
                    <MarketingProductShowcase />
                </section>

                <section id="features" className="scroll-mt-24 bg-[#F8FAFC] py-14 sm:py-16" aria-labelledby="features-heading">
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                        <div className="text-center">
                            <h2 id="features-heading" className="text-3xl font-bold tracking-tight text-[#001C56]">
                                Built for real fleet operations
                            </h2>
                            <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
                                Tevu ships the workflows carriers use every day—profit visibility, loads, billing, and secure multi-tenant data in one
                                U.S.-built TMS. Start with a free trial and scale with your fleet.
                            </p>
                        </div>
                        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {FEATURES.map(({ title, body, Icon }) => (
                                <li
                                    key={title}
                                    className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-6 transition hover:border-[#2889FE]/40 hover:bg-white hover:shadow-md"
                                >
                                    <span className="inline-flex rounded-xl bg-[#2889FE]/10 p-2.5 text-[#2889FE]">
                                        <Icon className="h-5 w-5" />
                                    </span>
                                    <h3 className="mt-4 text-base font-semibold text-[#001C56]">{title}</h3>
                                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                <section id="bruno-ai" className="scroll-mt-24 px-4 py-14 sm:px-6 lg:px-8">
                    <div className="mx-auto max-w-6xl rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-100 via-white to-[#2889FE]/5 px-6 py-10 sm:px-10 sm:py-12">
                        <div className="mx-auto max-w-3xl text-center">
                            <p className="text-sm font-semibold uppercase tracking-wide text-[#2889FE]">Bruno AI</p>
                            <h2 className="mt-3 text-2xl font-bold text-[#001C56] sm:text-3xl">In-app workflow guidance, screen-aware inside Tevu</h2>
                            <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
                                Bruno AI is a screen-aware assistant that guides your team through Tevu workflows—helping dispatchers and owners complete
                                steps in context. It does not query private financial records; it orients users inside the product they are already
                                using.
                            </p>
                            <Link
                                href="/auth/signup"
                                className="mt-8 inline-flex rounded-full bg-[#001C56] px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#001C56]/15 transition hover:bg-[#002875]"
                            >
                                Start Free Trial
                            </Link>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="border-t border-slate-200 bg-[#F8FAFC] py-10">
                <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 sm:px-6 lg:px-8">
                    <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
                        <TevuLockupOnLight className="h-8 w-auto" />
                        <nav className="flex flex-wrap gap-4 text-sm font-medium text-slate-600" aria-label="Footer">
                            <Link href="/auth/signup" className="hover:text-[#2889FE]">
                                Start Free Trial
                            </Link>
                            <Link href="/auth/login" className="hover:text-[#2889FE]">
                                Sign In
                            </Link>
                            <Link href="/docs" className="hover:text-[#2889FE]">
                                API Docs
                            </Link>
                        </nav>
                    </div>
                    <div className="flex flex-col gap-1 border-t border-slate-200/80 pt-6 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
                        <p>© {new Date().getFullYear()} Tevu Inc. · tevu.app</p>
                        <p>Manage every mile</p>
                    </div>
                </div>
            </footer>
        </div>
    );
}