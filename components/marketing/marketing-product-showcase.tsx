import { TevuIcon } from '@/components/brand/tevu-mark';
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

function DeltaPill({ children, tone }: { children: ReactNode; tone: 'green' | 'blue' }) {
    const toneClass = tone === 'green' ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700';
    return <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[9px] font-semibold ${toneClass}`}>{children}</span>;
}

function KpiCard({ label, value, delta, tone }: { label: string; value: string; delta: string; tone: 'green' | 'blue' }) {
    return (
        <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
            <p className="mt-1 text-lg font-bold tracking-tight text-[#001C56]">{value}</p>
            <DeltaPill tone={tone}>{delta}</DeltaPill>
        </div>
    );
}

function DashboardMock() {
    return (
        <BrowserChrome>
            <div className="flex min-h-[300px] bg-[#F8FAFC] sm:min-h-[340px]">
                <aside className="hidden w-[148px] shrink-0 border-r border-slate-100 bg-white px-2.5 py-4 sm:block">
                    <div className="mb-4 flex items-center gap-2 px-1">
                        <TevuIcon className="h-7 w-7 shrink-0" />
                        <span className="text-xs font-bold text-[#001C56]">Tevu</span>
                    </div>
                    <nav className="space-y-1 text-[10px] font-medium text-slate-500">
                        <p className="rounded-lg bg-[#2889FE]/10 px-2.5 py-2 text-[#2889FE]">Dashboard</p>
                        {['Loads', 'Freight Intel', 'Fuel & IFTA', 'Billing', 'Mailbox'].map((item) => (
                            <p key={item} className="rounded-lg px-2.5 py-2 hover:bg-slate-50">
                                {item}
                            </p>
                        ))}
                    </nav>
                </aside>
                <div className="min-w-0 flex-1 p-3 sm:p-4">
                    <p className="text-[10px] font-medium text-slate-400">Sample preview · Fleet overview</p>
                    <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                        <KpiCard label="Net Profit" value="$12.4k" delta="+14.2%" tone="green" />
                        <KpiCard label="Avg Rate / Mi" value="$2.41" delta="+3.8%" tone="green" />
                        <KpiCard label="Cost / Mi" value="$1.86" delta="-1.2%" tone="blue" />
                        <KpiCard label="Active Loads" value="18" delta="+4 loads" tone="blue" />
                    </div>
                    <div className="mt-4 grid gap-3 lg:grid-cols-5">
                        <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm lg:col-span-3">
                            <p className="text-[10px] font-semibold text-slate-500">Profit by lane · sample</p>
                            <svg viewBox="0 0 260 90" className="mt-2 h-[88px] w-full" aria-hidden>
                                {[0, 1, 2, 3].map((i) => (
                                    <line key={i} x1="0" y1={20 + i * 18} x2="260" y2={20 + i * 18} stroke="#E2E8F0" strokeDasharray="4 5" />
                                ))}
                                <path d="M12 62 L50 48 L88 36 L126 44 L164 30 L202 38" fill="none" stroke="#0EA5E9" strokeWidth="2.5" strokeLinecap="round" />
                                <path d="M12 62 L50 48 L88 36 L126 44 L164 30 L202 38 L202 72 L12 72 Z" fill="#2889FE" fillOpacity="0.12" />
                                {[12, 50, 88, 126, 164, 202].map((x, i) => (
                                    <rect key={x} x={x} y={62 - [18, 30, 42, 34, 48, 40][i]} width="24" height={[18, 30, 42, 34, 48, 40][i]} rx="4" fill="#2889FE" opacity={0.35 + i * 0.1} />
                                ))}
                            </svg>
                        </div>
                        <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm lg:col-span-2">
                            <p className="text-[10px] font-semibold text-slate-500">Recent lanes · margin</p>
                            <ul className="mt-2 space-y-2 text-[10px]">
                                {[
                                    ['ATL → DFW', 'Profitable', 'emerald'],
                                    ['ORD → PHX', 'Tight', 'amber'],
                                    ['LAX → DEN', 'Profitable', 'emerald'],
                                ].map(([lane, pill, tone]) => (
                                    <li key={lane} className="flex items-center justify-between gap-2 border-b border-slate-50 pb-2 last:border-0 last:pb-0">
                                        <span className="truncate font-medium text-slate-600">{lane}</span>
                                        <span
                                            className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold ${tone === 'emerald' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}
                                        >
                                            {pill}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </div>
            </div>
        </BrowserChrome>
    );
}

function PhoneMock() {
    return (
        <div className="relative z-20 mx-auto w-[min(100%,228px)] sm:w-[212px] lg:absolute lg:-bottom-10 lg:right-0 lg:mx-0 lg:w-[220px] lg:translate-x-6">
            <div className="rounded-[2.2rem] border-[7px] border-slate-950 bg-slate-950 p-1.5 shadow-[0_28px_60px_rgba(15,23,42,0.35)]">
                <div className="absolute left-1/2 top-2.5 z-10 h-[18px] w-[72px] -translate-x-1/2 rounded-full bg-slate-950" aria-hidden />
                <div className="overflow-hidden rounded-[1.65rem] bg-white pt-8">
                    <div className="bg-gradient-to-b from-slate-50 to-white px-3.5 pb-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                                <TevuIcon className="h-5 w-5" />
                                <span className="text-[11px] font-bold text-[#001C56]">Tevu</span>
                            </div>
                            <span className="text-[9px] font-medium text-slate-400">Sample</span>
                        </div>
                        <p className="mt-4 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Load Calculator</p>
                        <p className="mt-1 text-xs font-bold text-[#001C56]">Active Load</p>
                        <span className="mt-2 inline-flex rounded-full bg-emerald-100 px-2.5 py-1 text-[9px] font-bold tracking-wide text-emerald-700">GOOD LOAD</span>
                        <div className="mt-3 flex items-center gap-2 text-[10px] font-medium text-slate-600">
                            <span className="rounded-md bg-white px-2 py-1 shadow-sm">Atlanta, GA</span>
                            <span className="text-[#2889FE]">→</span>
                            <span className="rounded-md bg-white px-2 py-1 shadow-sm">Dallas, TX</span>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                            <div className="rounded-xl border border-slate-100 bg-white p-2.5 shadow-sm">
                                <p className="text-[8px] font-semibold uppercase text-slate-400">Est. net</p>
                                <p className="text-base font-bold text-[#001C56]">$1,842</p>
                            </div>
                            <div className="rounded-xl border border-slate-100 bg-white p-2.5 shadow-sm">
                                <p className="text-[8px] font-semibold uppercase text-slate-400">RPM</p>
                                <p className="text-base font-bold text-[#2889FE]">$2.18/mi</p>
                            </div>
                        </div>
                    </div>
                    <div className="flex justify-around border-t border-slate-100 bg-white px-2 py-2.5 text-[8px] font-semibold text-slate-400">
                        <span className="text-[#2889FE]">Home</span>
                        <span>Loads</span>
                        <span>Map</span>
                        <span>More</span>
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
                    <DashboardMock />
                </div>
                <div className="relative z-20 mt-8 lg:mt-0 lg:h-0">
                    <PhoneMock />
                </div>
            </div>
        </div>
    );
}