import type { ReactNode } from 'react';

function ShowcaseBackdrop() {
    return (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden" aria-hidden>
            <div className="absolute h-[min(100%,520px)] w-[min(100%,520px)] rounded-full bg-[radial-gradient(circle,_rgba(40,137,254,0.14)_0%,_rgba(40,137,254,0)_68%)]" />
            <div className="absolute h-[420px] w-[420px] rounded-full border border-[#2889FE]/10" />
            <div className="absolute h-[340px] w-[340px] rounded-full border border-slate-200/80" />
            <div className="absolute h-[260px] w-[260px] rounded-full border border-slate-100" />
        </div>
    );
}

function BrowserChrome({ children }: { children: ReactNode }) {
    return (
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_60px_rgba(15,23,42,0.12)]">
            <div className="flex items-center gap-2 border-b border-slate-100 bg-gradient-to-b from-slate-50 to-white px-4 py-2.5">
                <div className="flex gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
                </div>
                <div className="mx-auto flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-[10px] font-medium text-slate-500 shadow-sm sm:text-xs">
                    <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-700">dev</span>
                    tevu.app/dashboard
                </div>
            </div>
            {children}
        </div>
    );
}

function DashboardScreenshot() {
    return (
        <BrowserChrome>
            <img
                src="/assets/images/marketing/hero-dashboard-light.jpg"
                alt="Tevu light-mode fleet profit dashboard"
                width={1440}
                height={900}
                className="block h-auto w-full max-w-full bg-[#fafafa]"
                decoding="async"
            />
        </BrowserChrome>
    );
}

function PhoneHardwareTicks({ className }: { className: string }) {
    return <span aria-hidden className={`absolute w-[2px] rounded-full bg-gradient-to-b from-slate-300/90 via-slate-200 to-slate-400/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] ${className}`} />;
}

function PhoneScreenshot() {
    return (
        <div className="relative z-20 mx-auto w-[min(100%,228px)] sm:w-[212px] lg:absolute lg:-bottom-10 lg:right-0 lg:mx-0 lg:w-[220px] lg:translate-x-6">
            <div className="relative rounded-[2.75rem] bg-gradient-to-b from-slate-300 via-slate-400/80 to-slate-300 p-[2px] shadow-[0_28px_60px_-15px_rgba(15,23,42,0.28),0_12px_24px_-12px_rgba(15,23,42,0.16)]">
                <PhoneHardwareTicks className="-left-[2px] top-[18%] h-5" />
                <PhoneHardwareTicks className="-left-[2px] top-[28%] h-8" />
                <PhoneHardwareTicks className="-left-[2px] top-[38%] h-8" />
                <PhoneHardwareTicks className="-right-[2px] top-[26%] h-11" />
                <div className="rounded-[2.6rem] bg-[#111827] p-[7px] ring-1 ring-inset ring-white/10">
                    <div className="relative overflow-hidden rounded-[2.15rem] bg-white ring-1 ring-black/5">
                        <div className="pointer-events-none absolute left-1/2 top-2 z-10 h-4 w-16 -translate-x-1/2 rounded-full bg-[#090D16]" aria-hidden />
                        <img
                            src="/assets/images/marketing/hero-mobile-signin-light.jpg"
                            alt="Tevu mobile app sign-in screen"
                            width={390}
                            height={844}
                            className="block h-auto w-full max-w-full"
                            decoding="async"
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}

function FloatingPill({ icon, label, micro, className }: { icon: ReactNode; label: string; micro: string; className: string }) {
    return (
        <div
            className={`pointer-events-none hidden items-center gap-3 rounded-2xl border border-white/90 bg-white/95 px-4 py-3 shadow-[0_16px_40px_rgba(0,28,86,0.08)] backdrop-blur-md lg:flex ${className}`}
        >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2889FE]/10 text-[#2889FE]">{icon}</span>
            <span>
                <span className="block text-xs font-semibold text-[#001C56]">{label}</span>
                <span className="block text-[10px] text-slate-500">{micro}</span>
            </span>
        </div>
    );
}

export function MarketingProductShowcase() {
    return (
        <div id="showcase" className="relative mx-auto mt-14 max-w-5xl scroll-mt-24">
            <div className="relative overflow-visible px-2 py-10 sm:px-4 sm:py-12">
                <ShowcaseBackdrop />
                <FloatingPill
                    className="absolute -left-2 top-16 z-30 max-w-[240px] xl:-left-14"
                    label="Rate & Cost Per Mile"
                    micro="Live margin preview"
                    icon={
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                            <path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
                        </svg>
                    }
                />
                <FloatingPill
                    className="absolute -right-2 top-28 z-30 max-w-[240px] xl:-right-12"
                    label="PostgreSQL RLS"
                    micro="Isolated tenants"
                    icon={
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                            <path d="M7 11V8a5 5 0 0110 0v3M6 11h12v10H6z" />
                        </svg>
                    }
                />
                <div className="relative z-10 pr-0 lg:pr-28">
                    <DashboardScreenshot />
                </div>
                <div className="relative z-20 mt-8 lg:mt-0 lg:h-0">
                    <PhoneScreenshot />
                </div>
            </div>
        </div>
    );
}