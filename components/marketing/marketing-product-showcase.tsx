import { TevuIcon } from '@/components/brand/tevu-mark';
import type { ReactNode } from 'react';

function BrowserChrome({ children }: { children: ReactNode }) {
    return (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-200/60">
            <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/90 px-4 py-2.5">
                <div className="flex gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-400/90" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400/90" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/90" />
                </div>
                <div className="mx-auto flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-[10px] font-medium text-slate-500 sm:text-xs">
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-700">dev</span>
                    tevu.app/dashboard
                </div>
            </div>
            {children}
        </div>
    );
}

function KpiCard({ label, value, delta }: { label: string; value: string; delta: string }) {
    return (
        <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
            <p className="mt-1 text-lg font-bold text-[#001C56]">{value}</p>
            <p className="mt-0.5 text-[10px] text-slate-400">{delta}</p>
        </div>
    );
}

function DashboardMock() {
    return (
        <BrowserChrome>
            <div className="flex min-h-[280px] bg-slate-50/80 sm:min-h-[320px]">
                <aside className="hidden w-36 shrink-0 border-r border-slate-100 bg-white px-2 py-3 sm:block lg:w-40">
                    <div className="mb-3 flex items-center gap-1.5 px-1">
                        <TevuIcon className="h-6 w-6 shrink-0" />
                        <span className="text-xs font-bold text-[#001C56]">Tevu</span>
                    </div>
                    <nav className="space-y-0.5 text-[10px] font-medium text-slate-500">
                        <p className="rounded-lg bg-[#2889FE]/10 px-2 py-1.5 text-[#2889FE]">Dashboard</p>
                        <p className="px-2 py-1">Loads</p>
                        <p className="px-2 py-1">Freight Intel</p>
                        <p className="px-2 py-1">Fuel &amp; IFTA</p>
                        <p className="px-2 py-1">Billing</p>
                        <p className="px-2 py-1">Mailbox</p>
                    </nav>
                </aside>
                <div className="min-w-0 flex-1 p-3 sm:p-4">
                    <p className="text-[10px] font-medium text-slate-400">Sample preview · Fleet overview</p>
                    <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
                        <KpiCard label="Net Profit" value="$12.4k" delta="Sample week" />
                        <KpiCard label="Avg Rate / Mi" value="$2.41" delta="Sample lanes" />
                        <KpiCard label="Cost / Mi" value="$1.86" delta="Sample profile" />
                        <KpiCard label="Active Loads" value="18" delta="Sample count" />
                    </div>
                    <div className="mt-3 grid gap-2 lg:grid-cols-5">
                        <div className="rounded-xl border border-slate-100 bg-white p-2 lg:col-span-3">
                            <p className="text-[10px] font-semibold text-slate-500">Profit by lane · sample</p>
                            <svg viewBox="0 0 240 72" className="mt-2 h-16 w-full text-[#2889FE]" aria-hidden>
                                <rect x="8" y="40" width="28" height="28" rx="4" fill="currentColor" opacity="0.35" />
                                <rect x="44" y="28" width="28" height="40" rx="4" fill="currentColor" opacity="0.55" />
                                <rect x="80" y="18" width="28" height="50" rx="4" fill="currentColor" opacity="0.75" />
                                <rect x="116" y="32" width="28" height="36" rx="4" fill="#001C56" opacity="0.85" />
                                <rect x="152" y="24" width="28" height="44" rx="4" fill="currentColor" />
                                <polyline
                                    points="22,38 58,30 94,22 130,34 166,26"
                                    fill="none"
                                    stroke="#001C56"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                />
                            </svg>
                        </div>
                        <div className="rounded-xl border border-slate-100 bg-white p-2 lg:col-span-2">
                            <p className="text-[10px] font-semibold text-slate-500">U.S. profit map · recent loads</p>
                            <ul className="mt-2 space-y-1.5 text-[10px]">
                                <li className="flex items-center justify-between gap-2">
                                    <span className="truncate text-slate-600">ATL → DFW</span>
                                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-semibold text-emerald-700">Profitable</span>
                                </li>
                                <li className="flex items-center justify-between gap-2">
                                    <span className="truncate text-slate-600">ORD → PHX</span>
                                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-semibold text-amber-800">Tight</span>
                                </li>
                                <li className="flex items-center justify-between gap-2">
                                    <span className="truncate text-slate-600">LAX → DEN</span>
                                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-semibold text-emerald-700">Profitable</span>
                                </li>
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
        <div className="mx-auto w-[min(100%,220px)] rounded-[2rem] border-[6px] border-slate-900 bg-slate-900 p-1.5 shadow-2xl shadow-slate-400/30 sm:w-[200px] lg:absolute lg:bottom-6 lg:right-4 lg:w-[210px]">
            <div className="overflow-hidden rounded-[1.4rem] bg-white">
                <div className="bg-slate-50 px-3 pb-2 pt-6">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1">
                            <TevuIcon className="h-5 w-5" />
                            <span className="text-[11px] font-bold text-[#001C56]">Tevu</span>
                        </div>
                        <span className="text-[9px] font-medium text-slate-400">Sample</span>
                    </div>
                    <p className="mt-3 text-[10px] font-semibold text-slate-500">Load Calculator</p>
                    <p className="mt-1 text-xs font-bold text-[#001C56]">Active Load</p>
                    <span className="mt-2 inline-block rounded-full bg-emerald-100 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide text-emerald-700">
                        GOOD LOAD
                    </span>
                    <p className="mt-3 text-[10px] text-slate-500">Atlanta, GA → Dallas, TX</p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                        <div className="rounded-lg border border-slate-100 bg-white p-2">
                            <p className="text-[8px] uppercase text-slate-400">Est. net</p>
                            <p className="text-sm font-bold text-[#001C56]">$1,842</p>
                        </div>
                        <div className="rounded-lg border border-slate-100 bg-white p-2">
                            <p className="text-[8px] uppercase text-slate-400">RPM</p>
                            <p className="text-sm font-bold text-[#2889FE]">$2.18</p>
                        </div>
                    </div>
                </div>
                <div className="flex justify-around border-t border-slate-100 bg-white px-2 py-2 text-[8px] font-medium text-slate-400">
                    <span className="text-[#2889FE]">Home</span>
                    <span>Loads</span>
                    <span>Map</span>
                    <span>More</span>
                </div>
            </div>
        </div>
    );
}

function FloatingPill({ children, className }: { children: ReactNode; className: string }) {
    return (
        <div
            className={`pointer-events-none hidden rounded-full border border-white/80 bg-white/90 px-4 py-2 text-xs font-medium text-[#001C56] shadow-lg shadow-slate-200/50 backdrop-blur-sm lg:block ${className}`}
        >
            {children}
        </div>
    );
}

export function MarketingProductShowcase() {
    return (
        <div id="showcase" className="relative mx-auto mt-12 max-w-5xl scroll-mt-24 px-2 sm:px-0">
            <div className="rounded-3xl bg-gradient-to-b from-[#2889FE]/[0.06] via-slate-50/70 to-transparent px-3 pb-10 pt-8 sm:px-6 sm:pb-12">
                <FloatingPill className="absolute left-4 top-8 z-10 max-w-[200px]">Rate &amp; Cost Per Mile · Live Margin</FloatingPill>
                <FloatingPill className="absolute right-6 top-12 z-10 max-w-[200px]">PostgreSQL RLS · Isolated Tenants</FloatingPill>
                <div className="relative lg:pb-8">
                    <DashboardMock />
                    <div className="mt-6 lg:mt-0">
                        <PhoneMock />
                    </div>
                </div>
            </div>
        </div>
    );
}