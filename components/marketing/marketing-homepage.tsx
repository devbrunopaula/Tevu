import { TevuLockupOnLight } from '@/components/brand/tevu-mark';
import { MarketingBrunoSpotlightVisual } from '@/components/marketing/marketing-bento-previews';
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

const HEADER_SIGN_IN_CLASS =
    'inline-flex shrink-0 items-center justify-center rounded-full bg-[#001C56] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#002875]';

export function MarketingHomepage() {
    return (
        <div className="flex min-h-dvh flex-col overflow-x-clip bg-white text-[#001C56]">
            <header className="sticky top-0 z-50 border-b border-slate-200/70 bg-white/90 backdrop-blur-md" data-marketing-header>
                <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6 lg:px-8">
                    <Link href="/" className="relative z-10 inline-flex shrink-0 items-center" aria-label="Tevu home">
                        <TevuLockupOnLight className="h-8 w-auto max-w-[min(100%,180px)] sm:h-9 sm:max-w-[min(100%,200px)]" />
                    </Link>
                    <nav className="pointer-events-none absolute inset-x-0 hidden justify-center md:flex" aria-label="Sections">
                        <div className="pointer-events-auto flex items-center rounded-full bg-slate-100/90 p-1">
                            {HEADER_NAV.map((item) => (
                                <a
                                    key={item.label}
                                    href={item.href}
                                    className={
                                        item.active
                                            ? 'rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#001C56] shadow-sm shadow-slate-200/80 sm:px-4 sm:py-2 sm:text-sm'
                                            : 'rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-600 transition hover:text-[#001C56] sm:px-4 sm:py-2 sm:text-sm'
                                    }
                                >
                                    {item.label}
                                </a>
                            ))}
                        </div>
                    </nav>
                    <div className="relative z-10 flex shrink-0 items-center gap-2">
                        <Link
                            href="/auth/signup"
                            data-header-cta="trial"
                            className="hidden items-center rounded-full border border-[#2889FE]/40 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#001C56] shadow-sm ring-1 ring-[#2889FE]/20 transition hover:border-[#2889FE] hover:bg-[#2889FE]/5 sm:inline-flex"
                        >
                            Start Free Trial
                        </Link>
                        <Link href="/auth/login" data-header-cta="sign-in" className={HEADER_SIGN_IN_CLASS}>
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
                        <span className="text-[#2889FE]">Profit</span> On Every Mile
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
                    <div className="mx-auto grid max-w-6xl gap-8 rounded-3xl bg-[#001C56] p-8 text-white shadow-xl lg:grid-cols-2 lg:items-center lg:p-12">
                        <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7CB8FF]">Bruno AI</p>
                            <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Screen-aware workflow guidance inside Tevu</h2>
                            <p className="mt-4 text-sm leading-relaxed text-slate-100 sm:text-base">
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
                        <div className="rounded-2xl border border-white/10 bg-[#0B2C78]/40 p-5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-[#A5D0FF]">In-app preview · sample</p>
                            <div className="mt-4">
                                <MarketingBrunoSpotlightVisual />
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