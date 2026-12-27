import { TevuLockupOnDark } from '@/components/brand/tevu-mark';
import Link from 'next/link';

const FEATURES = [
    {
        title: 'Profit Dashboard',
        body: 'Fleet overview with live KPIs so owners and dispatchers see margin and utilization at a glance.',
    },
    {
        title: 'Rate & cost per mile',
        body: 'Track lane-level revenue against your cost profiles to know which freight actually pays.',
    },
    {
        title: 'U.S. profit map',
        body: 'Visualize load profitability across states and regions on an interactive U.S. map.',
    },
    {
        title: 'Loads & rate confirmations',
        body: 'Import rate confirmation PDFs, build loads, and keep dispatch data in one workspace.',
    },
    {
        title: 'Billing, reports & history',
        body: 'Invoice-ready billing views, operational reports, and searchable load history.',
    },
    {
        title: 'Mailbox',
        body: 'Carrier mailbox for operational email without leaving the TMS.',
    },
    {
        title: 'Multi-tenant isolation',
        body: 'PostgreSQL row-level security keeps each carrier’s data isolated in the cloud.',
    },
    {
        title: 'Bruno AI',
        body: 'Screen-aware in-app workflow guidance that helps your team complete tasks in Tevu.',
    },
] as const;

export function MarketingHomepage() {
    return (
        <div className="flex min-h-dvh flex-col bg-[#001C56] text-white">
            <header className="border-b border-white/10">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
                    <Link href="/" className="inline-flex shrink-0 items-center" aria-label="Tevu home">
                        <TevuLockupOnDark className="h-9 w-auto max-w-[min(100%,220px)]" />
                    </Link>
                    <nav className="flex flex-wrap items-center gap-3 sm:gap-4" aria-label="Primary">
                        <Link
                            href="/auth/login"
                            className="rounded-md border border-white/80 px-4 py-2 text-sm font-semibold uppercase text-white transition hover:bg-white/10"
                        >
                            Sign In
                        </Link>
                        <Link href="/auth/signup" className="btn btn-primary px-4 py-2 text-sm font-semibold uppercase">
                            Start Free Trial
                        </Link>
                    </nav>
                </div>
            </header>

            <main className="flex-1">
                <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
                    <p className="text-sm font-semibold uppercase tracking-wide text-[#2889FE]">Manage every mile</p>
                    <h1 className="mt-3 max-w-4xl text-3xl font-extrabold leading-tight sm:text-4xl lg:text-5xl">
                        Trucking TMS for carriers, fleets, and owner-operators
                    </h1>
                    <p className="mt-6 max-w-3xl text-base leading-relaxed text-white/90 sm:text-lg">
                        Tevu (tevu.app) is a U.S.-based multi-tenant trucking Transportation Management System (TMS) by Tevu Inc. built for
                        carriers, fleets, owner-operators, and independent BCOs. Manage every mile with real-time Profit Dashboards, Cost Per Mile
                        tracking, U.S. Load Profitability Maps, rate confirmation imports, billing, and Bruno AI in-app workflow guidance.
                    </p>
                    <div className="mt-8 flex flex-wrap gap-3">
                        <Link href="/auth/signup" className="btn btn-primary px-6 py-2.5 text-sm font-semibold uppercase">
                            Start Free Trial
                        </Link>
                        <Link
                            href="/auth/login"
                            className="rounded-md border border-white/80 px-6 py-2.5 text-sm font-semibold uppercase text-white transition hover:bg-white/10"
                        >
                            Sign In
                        </Link>
                        <Link
                            href="/docs"
                            className="rounded-md border border-white/80 px-6 py-2.5 text-sm font-semibold uppercase text-white transition hover:bg-white/10"
                        >
                            API Docs
                        </Link>
                    </div>
                </section>

                <section className="bg-white py-12 text-[#001C56] dark:bg-[#0a245c]" aria-labelledby="features-heading">
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                        <h2 id="features-heading" className="text-2xl font-bold text-[#001C56] dark:text-white">
                            Built for real fleet operations
                        </h2>
                        <p className="mt-2 max-w-2xl text-sm text-[#001C56]/80 dark:text-white/80">
                            Tevu ships the workflows carriers use every day—profit visibility, loads, billing, and secure multi-tenant data in one
                            U.S.-built TMS. Start with a free trial and scale with your fleet.
                        </p>
                        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                            {FEATURES.map((feature) => (
                                <li key={feature.title} className="panel border border-[#001C56]/10 bg-white p-5 dark:border-white/10 dark:bg-[#001C56]">
                                    <h3 className="text-base font-semibold text-[#001C56] dark:text-white">{feature.title}</h3>
                                    <p className="mt-2 text-sm leading-relaxed text-[#001C56]/75 dark:text-white/80">{feature.body}</p>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>
            </main>

            <footer className="border-t border-white/10 py-6">
                <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 text-sm text-white/70 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
                    <p>© {new Date().getFullYear()} Tevu Inc. · tevu.app</p>
                    <p className="text-white/60">Multi-tenant cloud TMS · Manage every mile</p>
                </div>
            </footer>
        </div>
    );
}