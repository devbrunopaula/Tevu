import { TevuLockupOnLight } from '@/components/brand/tevu-mark';
import { MarketingFeatureBento } from '@/components/marketing/marketing-feature-bento';
import { MarketingProductShowcase } from '@/components/marketing/marketing-product-showcase';
import { TEVU_ENTITY_DESCRIPTION } from '@/lib/seo/site';
import Link from 'next/link';

const HEADER_NAV = [
    { href: '#', label: 'Home', active: true },
    { href: '#features', label: 'Features', active: false },
    { href: '#showcase', label: 'Freight Intel', active: false },
    { href: '#bruno-ai', label: 'Bruno AI', active: false },
] as const;

function SignInLink({ className = '' }: { className?: string }) {
    return (
        <Link href="/auth/login" className={`inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-[#001C56] ${className}`}>
            Sign In
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M5 10h10M11 6l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        </Link>
    );
}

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
                            className="rounded-full border border-[#2889FE]/50 bg-white px-4 py-2 text-sm font-semibold text-[#001C56] shadow-sm ring-1 ring-[#2889FE]/25 transition hover:border-[#2889FE] hover:bg-[#2889FE]/5"
                        >
                            Start Free Trial
                        </Link>
                        <Link href="/auth/login" className="rounded-full bg-[#001C56] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#002875]">
                            Sign In
                        </Link>
                    </div>
                </div>
            </header>

            <main className="flex-1">
                <section className="mx-auto max-w-6xl px-4 pb-2 pt-10 text-center sm:px-6 sm:pt-14 lg:px-8 lg:pt-16">
                    <p className="mx-auto inline-flex rounded-full border border-[#2889FE]/20 bg-[#2889FE]/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-[#2889FE]">
                        Manage every mile · Multi-tenant Cloud TMS
                    </p>
                    <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#001C56] sm:text-5xl lg:text-6xl">
                        Trucking TMS Built For{' '}
                        <span className="bg-gradient-to-r from-[#2889FE] to-[#0EA5E9] bg-clip-text text-transparent">Profit</span> On Every Mile
                    </h1>
                    <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">{TEVU_ENTITY_DESCRIPTION}</p>
                    <div className="mt-8 flex flex-wrap items-center justify-center gap-5">
                        <Link
                            href="/auth/signup"
                            className="rounded-full bg-[#001C56] px-7 py-3.5 text-sm font-semibold text-white shadow-[0_12px_30px_rgba(0,28,86,0.18)] transition hover:bg-[#002875]"
                        >
                            Start Free Trial
                        </Link>
                        <SignInLink />
                    </div>
                    <MarketingProductShowcase />
                </section>

                <section id="features" className="scroll-mt-24 bg-white py-14 sm:py-16" aria-labelledby="features-heading">
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                        <div className="text-center">
                            <h2 id="features-heading" className="text-3xl font-semibold tracking-tight text-[#001C56]">
                                Built for real fleet operations
                            </h2>
                            <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
                                Tevu ships the workflows carriers use every day—profit visibility, loads, billing, and secure multi-tenant data in one
                                U.S.-built TMS. Start with a free trial and scale with your fleet.
                            </p>
                        </div>
                        <MarketingFeatureBento />
                    </div>
                </section>

                <section id="bruno-ai" className="scroll-mt-24 px-4 py-14 sm:px-6 lg:px-8">
                    <div className="mx-auto grid max-w-6xl gap-8 rounded-3xl bg-gradient-to-br from-[#001C56] via-[#062870] to-[#0E3EA1] p-8 text-white shadow-xl lg:grid-cols-2 lg:items-center lg:p-12">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7CB8FF]">Bruno AI</p>
                            <h2 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">Screen-aware workflow guidance inside Tevu</h2>
                            <p className="mt-4 text-sm leading-relaxed text-blue-100/90 sm:text-base">
                                Bruno AI guides owners and dispatchers step by step inside every Tevu screen—helping your team move faster without
                                leaving the workflow.
                            </p>
                            <Link
                                href="/auth/signup"
                                className="mt-8 inline-flex rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-[#001C56] shadow-lg shadow-black/20 transition hover:bg-slate-50"
                            >
                                Start Free Trial
                            </Link>
                        </div>
                        <div className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-md">
                            <p className="text-xs font-semibold uppercase tracking-wide text-[#A5D0FF]">In-app preview · sample</p>
                            <div className="mt-4 rounded-2xl bg-white/95 p-4 text-[#001C56] shadow-lg">
                                <p className="text-[11px] font-semibold text-slate-500">You asked</p>
                                <p className="mt-1 text-sm font-medium">How do I send this load to billing?</p>
                                <div className="mt-4 rounded-2xl bg-[#F8FAFC] p-3 text-sm leading-relaxed text-slate-700">
                                    <p className="font-semibold text-[#2889FE]">Bruno</p>
                                    <p className="mt-1">Open Loads → select the load → Billing tab → Mark ready once documents are attached.</p>
                                </div>
                            </div>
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