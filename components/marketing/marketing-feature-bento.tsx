import type { ReactNode } from 'react';

function DotGrid({ className = '' }: { className?: string }) {
    return (
        <svg className={`text-slate-200 ${className}`} viewBox="0 0 120 80" aria-hidden>
            {Array.from({ length: 8 }).flatMap((_, row) =>
                Array.from({ length: 12 }).map((__, col) => (
                    <circle key={`${row}-${col}`} cx={8 + col * 10} cy={8 + row * 10} r="1.2" fill="currentColor" />
                )),
            )}
        </svg>
    );
}

function BentoShell({ title, body, className, children }: { title: string; body: string; className?: string; children: ReactNode }) {
    return (
        <li className={`relative flex flex-col rounded-3xl border border-slate-200/70 bg-[#F8FAFC] p-7 overflow-hidden ${className ?? ''}`}>
            <div className="relative z-10 max-w-md">
                <h3 className="text-base font-semibold tracking-tight text-[#001C56]">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
            </div>
            <div className="relative mt-6 flex flex-1 items-end justify-center">{children}</div>
        </li>
    );
}

function ProfitDashboardArt() {
    return (
        <div className="relative w-full max-w-sm rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
            <DotGrid className="pointer-events-none absolute right-0 top-0 h-24 w-32 opacity-60" />
            <div className="grid grid-cols-3 gap-2">
                {['$12.4k', '$2.41', '18'].map((v, i) => (
                    <div key={v} className="rounded-lg bg-slate-50 px-2 py-2 text-center">
                        <p className="text-[9px] text-slate-400">{['Net', 'RPM', 'Loads'][i]}</p>
                        <p className="text-xs font-bold text-[#001C56]">{v}</p>
                    </div>
                ))}
            </div>
            <svg viewBox="0 0 200 48" className="mt-2 h-12 w-full" aria-hidden>
                <line x1="0" y1="40" x2="200" y2="40" stroke="#E2E8F0" strokeDasharray="4 4" />
                <rect x="12" y="22" width="22" height="18" rx="3" fill="#2889FE" opacity="0.35" />
                <rect x="44" y="14" width="22" height="26" rx="3" fill="#2889FE" opacity="0.55" />
                <rect x="76" y="8" width="22" height="32" rx="3" fill="#2889FE" opacity="0.75" />
                <rect x="108" y="18" width="22" height="22" rx="3" fill="#001C56" opacity="0.85" />
                <path d="M20 30 L50 22 L82 14 L114 24" fill="none" stroke="#0EA5E9" strokeWidth="2" />
            </svg>
        </div>
    );
}

function RateGaugeArt() {
    return (
        <svg viewBox="0 0 160 100" className="h-28 w-full max-w-[200px]" aria-hidden>
            <path d="M20 80 A60 60 0 0 1 140 80" fill="none" stroke="#E2E8F0" strokeWidth="10" strokeLinecap="round" />
            <path d="M20 80 A60 60 0 0 1 95 35" fill="none" stroke="#2889FE" strokeWidth="10" strokeLinecap="round" />
            <circle cx="80" cy="80" r="4" fill="#001C56" />
            <text x="80" y="68" textAnchor="middle" fill="#001C56" fontSize="14" fontWeight="700">
                $2.18/mi
            </text>
        </svg>
    );
}

function UsMapArt() {
    return (
        <svg viewBox="0 0 200 110" className="h-28 w-full max-w-[220px]" aria-hidden>
            <rect x="10" y="20" width="28" height="18" rx="4" fill="#2889FE" opacity="0.25" />
            <rect x="44" y="12" width="34" height="22" rx="4" fill="#2889FE" opacity="0.45" />
            <rect x="86" y="8" width="30" height="26" rx="4" fill="#0EA5E9" opacity="0.55" />
            <rect x="124" y="16" width="36" height="20" rx="4" fill="#001C56" opacity="0.75" />
            <rect x="58" y="44" width="40" height="24" rx="4" fill="#2889FE" opacity="0.35" />
            <rect x="108" y="50" width="32" height="18" rx="4" fill="#10B981" opacity="0.45" />
            <text x="100" y="92" textAnchor="middle" fill="#94A3B8" fontSize="10">
                Regional profitability
            </text>
        </svg>
    );
}

function RateConArt() {
    return (
        <div className="w-full max-w-[200px] rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex items-center gap-2">
                <span className="rounded-lg bg-red-50 px-2 py-1 text-[10px] font-bold text-red-500">PDF</span>
                <span className="text-[10px] font-semibold text-slate-600">Rate confirmation</span>
            </div>
            <div className="mt-2 space-y-1.5">
                <div className="h-2 rounded bg-slate-100" />
                <div className="h-2 w-[80%] rounded bg-slate-100" />
                <div className="h-2 w-[60%] rounded bg-[#2889FE]/20" />
            </div>
        </div>
    );
}

function BillingArt() {
    return (
        <div className="flex flex-wrap gap-2">
            {['Invoiced', 'Ready', 'Paid'].map((label, i) => (
                <span
                    key={label}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${i === 0 ? 'bg-amber-100 text-amber-800' : i === 1 ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}
                >
                    {label}
                </span>
            ))}
        </div>
    );
}

function MailboxArt() {
    return (
        <div className="w-full max-w-[200px] rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>Inbox</span>
                <span className="rounded-full bg-[#2889FE]/15 px-2 py-0.5 font-semibold text-[#2889FE]">3 new</span>
            </div>
            <div className="mt-2 space-y-2">
                <div className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-1.5 text-[10px] text-slate-600">Dispatch update · Lane confirmed</div>
                <div className="rounded-lg border border-slate-100 bg-white px-2 py-1.5 text-[10px] text-slate-600">Broker paperwork received</div>
            </div>
        </div>
    );
}

function RlsArt() {
    return (
        <div className="relative w-full max-w-[220px] rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <DotGrid className="absolute inset-0 h-full w-full opacity-40" />
            <div className="relative flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#001C56] text-white">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <path d="M7 11V8a5 5 0 0110 0v3" />
                        <rect x="5" y="11" width="14" height="10" rx="2" />
                    </svg>
                </span>
                <div>
                    <p className="text-xs font-semibold text-[#001C56]">Tenant A</p>
                    <p className="text-[10px] text-slate-500">RLS isolated rows</p>
                </div>
            </div>
        </div>
    );
}

function BrunoArt() {
    return (
        <div className="w-full max-w-[220px] rounded-2xl border border-[#2889FE]/25 bg-gradient-to-br from-white to-[#2889FE]/10 p-3 shadow-sm">
            <p className="text-[10px] font-semibold text-[#2889FE]">Bruno</p>
            <p className="mt-1 text-[11px] font-medium text-[#001C56]">Next: confirm pickup window</p>
            <div className="mt-2 rounded-xl bg-white px-2.5 py-2 text-[10px] text-slate-600 shadow-sm">Tap Billing → mark ready when POD uploads.</div>
        </div>
    );
}

const FEATURES = [
    {
        title: 'Profit Dashboard',
        body: 'Fleet overview with live KPIs so owners and dispatchers see margin and utilization at a glance.',
        className: 'md:col-span-4 lg:col-span-4 min-h-[280px]',
        art: <ProfitDashboardArt />,
    },
    {
        title: 'Rate & cost per mile',
        body: 'Track lane-level revenue against your cost profiles to know which freight actually pays.',
        className: 'md:col-span-2 lg:col-span-2 min-h-[220px]',
        art: <RateGaugeArt />,
    },
    {
        title: 'U.S. profit map',
        body: 'Visualize load profitability across states and regions on an interactive U.S. map.',
        className: 'md:col-span-3 lg:col-span-3 min-h-[200px]',
        art: <UsMapArt />,
    },
    {
        title: 'Loads & rate confirmations',
        body: 'Import rate confirmation PDFs, build loads, and keep dispatch data in one workspace.',
        className: 'md:col-span-3 lg:col-span-3 min-h-[200px]',
        art: <RateConArt />,
    },
    {
        title: 'Billing, reports & history',
        body: 'Invoice-ready billing views, operational reports, and searchable load history.',
        className: 'md:col-span-2 lg:col-span-2 min-h-[180px]',
        art: <BillingArt />,
    },
    {
        title: 'Mailbox',
        body: 'Carrier mailbox for operational email without leaving the TMS.',
        className: 'md:col-span-2 lg:col-span-2 min-h-[180px]',
        art: <MailboxArt />,
    },
    {
        title: 'Multi-tenant isolation',
        body: 'PostgreSQL row-level security keeps each carrier’s data isolated in the cloud.',
        className: 'md:col-span-3 lg:col-span-3 min-h-[200px]',
        art: <RlsArt />,
    },
    {
        title: 'Bruno AI',
        body: 'Screen-aware in-app workflow guidance that helps your team complete tasks in Tevu.',
        className: 'md:col-span-3 lg:col-span-3 min-h-[200px]',
        art: <BrunoArt />,
    },
] as const;

export function MarketingFeatureBento() {
    return (
        <ul className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-6">
            {FEATURES.map((feature) => (
                <BentoShell key={feature.title} title={feature.title} body={feature.body} className={feature.className}>
                    {feature.art}
                </BentoShell>
            ))}
        </ul>
    );
}