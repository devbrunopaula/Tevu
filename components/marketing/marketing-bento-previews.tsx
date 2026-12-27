import IconBarChart from '@/components/icon/icon-bar-chart';
import IconDollarSign from '@/components/icon/icon-dollar-sign';
import IconTrendingUp from '@/components/icon/icon-trending-up';
import { MarketingBentoUsMapPreview } from '@/components/marketing/marketing-bento-us-map-preview';
import { LOAD_STATUS_LABELS, type LoadStatus } from '@/lib/loads/dispatch';
import { mailRowClass, mailSenderClass, mailSubjectClass, MAIL_UNREAD_DOT_CLASS } from '@/lib/mailbox/rows';

const fleetCardClass =
    'panel relative border border-[#e0e6ed] !p-3 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]';

function SparklineWave({ color, points }: { color: string; points: number[] }) {
    const min = Math.min(...points);
    const max = Math.max(...points);
    const range = max - min || 1;
    const w = 140;
    const h = 40;
    const coords = points.map((value, i) => {
        const x = 4 + (i / (points.length - 1)) * (w - 8);
        const y = 6 + (1 - (value - min) / range) * (h - 12);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const line = `M ${coords.join(' L ')}`;
    const area = `${line} L ${(w - 4).toFixed(1)},${h} L 4,${h} Z`;
    const gradId = `bento-spark-${color.replace('#', '')}`;
    return (
        <svg viewBox={`0 0 ${w} ${h}`} className="h-10 w-full" aria-hidden>
            <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity="0.35" />
                    <stop offset="100%" stopColor={color} stopOpacity="0.02" />
                </linearGradient>
            </defs>
            <path d={area} fill={`url(#${gradId})`} />
            <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </svg>
    );
}

function WeeklyProfitBars() {
    const days = [
        { label: 'Mon', rev: 42, cost: 14 },
        { label: 'Tue', rev: 51, cost: 16 },
        { label: 'Wed', rev: 48, cost: 15 },
        { label: 'Thu', rev: 62, cost: 18 },
        { label: 'Fri', rev: 59, cost: 17 },
        { label: 'Sat', rev: 36, cost: 11 },
        { label: 'Sun', rev: 44, cost: 13 },
    ];
    const max = Math.max(...days.map((d) => d.rev + d.cost));
    return (
        <div className="flex h-14 items-end justify-between gap-1 px-1">
            {days.map((day) => {
                const total = day.rev + day.cost;
                const heightPct = (total / max) * 100;
                const revPct = (day.rev / total) * 100;
                return (
                    <div key={day.label} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
                        <div className="flex w-full max-w-[22px] flex-col justify-end rounded-md bg-[#eef0f6]" style={{ height: `${heightPct}%`, minHeight: '18px' }}>
                            <div className="w-full rounded-md bg-primary" style={{ height: `${revPct}%`, minHeight: '6px' }} />
                        </div>
                        <span className="text-[8px] font-semibold text-[#888ea8]">{day.label.slice(0, 1)}</span>
                    </div>
                );
            })}
        </div>
    );
}

export function MarketingBentoProfitDashboardPreview() {
    return (
        <div className="fleet-profit panel w-full max-w-md overflow-hidden border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)]">
            <div className="flex items-center gap-2 px-4 pb-1 pt-3">
                <IconBarChart className="h-4 w-4 text-primary" />
                <h5 className="text-sm font-bold text-black">Profitability</h5>
            </div>
            <div className="px-4">
                <div className="rounded-lg bg-[#f1f4ff] px-3 py-2.5">
                    <div className="fleet-profit-figure text-2xl font-extrabold leading-none tabular-nums text-black">$40,055.76</div>
                    <div className="mt-1 flex items-center gap-2">
                        <p className="text-[11px] font-semibold text-[#888ea8]">Net Profit</p>
                        <span className="inline-flex items-center rounded-full bg-success/15 px-1.5 py-0.5 text-[9px] font-bold tabular-nums text-success">+6.8% YoY</span>
                    </div>
                </div>
            </div>
            <div className="px-4 py-2">
                <p className="mb-1 text-[11px] font-bold text-black">Weekly Profit</p>
                <WeeklyProfitBars />
                <div className="mt-1 flex items-center gap-3 text-[9px] font-semibold text-[#3b3f5c]">
                    <span className="inline-flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                        Revenue
                    </span>
                    <span className="inline-flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#d5dbe8]" />
                        Fuel &amp; Cost
                    </span>
                </div>
            </div>
        </div>
    );
}

export function MarketingBentoRateCostPreview() {
    return (
        <div className="grid w-full max-w-[220px] grid-cols-1 gap-2">
            <article className={`${fleetCardClass} !p-0`} data-kpi-card="rate-per-mile">
                <div className="px-3 pt-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <IconTrendingUp className="h-3.5 w-3.5" />
                    </span>
                    <p className="mt-1 text-lg font-extrabold tabular-nums text-primary">
                        $4.79<span className="ml-0.5 text-[10px] font-semibold text-[#888ea8]">/mi</span>
                    </p>
                    <p className="text-[10px] font-semibold text-[#506690]">Rate per Mile</p>
                </div>
                <SparklineWave color="#4361ee" points={[4.1, 4.35, 4.28, 4.52, 4.61, 4.55, 4.79]} />
            </article>
            <article className={`${fleetCardClass} !p-0`} data-kpi-card="cost-per-mile">
                <div className="px-3 pt-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-success/10 text-success">
                        <IconDollarSign className="h-3.5 w-3.5" />
                    </span>
                    <p className="mt-1 text-lg font-extrabold tabular-nums text-success">
                        $1.05<span className="ml-0.5 text-[10px] font-semibold text-[#888ea8]">/mi</span>
                    </p>
                    <p className="text-[10px] font-semibold text-[#506690]">Cost per Mile</p>
                </div>
                <SparklineWave color="#00ab55" points={[1.12, 1.08, 1.05, 1.07, 1.04, 1.06, 1.05]} />
            </article>
        </div>
    );
}

export function MarketingBentoProfitMapPreview() {
    return <MarketingBentoUsMapPreview />;
}

function LoadStatusPill({ status }: { status: LoadStatus }) {
    const bg =
        status === 'booked'
            ? 'bg-primary/10 text-primary'
            : status === 'in_route'
              ? 'bg-warning/15 text-warning'
              : 'bg-success/15 text-success';
    return <span className={`inline-flex rounded-full px-2 py-0.5 text-[9px] font-semibold ${bg}`}>{LOAD_STATUS_LABELS[status]}</span>;
}

export function MarketingBentoLoadsPreview() {
    return (
        <div className="w-full max-w-[240px] overflow-hidden rounded-md border border-[#e0e6ed] bg-white shadow-[0_2px_6px_rgba(0,0,0,0.04)]">
            <div className="border-b border-[#e0e6ed] bg-[#f6f8fa] px-3 py-1.5 text-[9px] font-bold uppercase tracking-wide text-[#888ea8]">Loads</div>
            <ul className="divide-y divide-[#e0e6ed] text-[10px]">
                <li className="flex items-center justify-between gap-2 px-3 py-2">
                    <div>
                        <p className="font-bold text-[#0e1726]">LD-24018</p>
                        <p className="text-[#888ea8]">Atlanta, GA → Dallas, TX</p>
                    </div>
                    <LoadStatusPill status="in_route" />
                </li>
                <li className="flex items-center justify-between gap-2 px-3 py-2">
                    <div>
                        <p className="font-bold text-[#0e1726]">LD-24002</p>
                        <p className="text-[#888ea8]">Chicago, IL → Phoenix, AZ</p>
                    </div>
                    <LoadStatusPill status="booked" />
                </li>
            </ul>
            <div className="flex items-center gap-2 border-t border-[#e0e6ed] bg-[#f8fafc] px-3 py-2">
                <span className="rounded bg-danger/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-danger">PDF</span>
                <span className="truncate text-[10px] font-semibold text-[#506690]">RC-LD-24018.pdf</span>
            </div>
            <div className="flex gap-1.5 px-3 pb-2">
                <LoadStatusPill status="delivered" />
            </div>
        </div>
    );
}

function MarketingInvoicePill({ label, tone }: { label: string; tone: 'invoiced' | 'ready' | 'paid' }) {
    const styles =
        tone === 'invoiced'
            ? 'bg-[#eaf1ff] text-[#4361ee]'
            : tone === 'ready'
              ? 'bg-[#fff9ed] text-[#e2a03f]'
              : 'bg-[#ddf5f0] text-[#00ab55]';
    return <span className={`inline-flex h-[20px] items-center rounded-[4px] px-2 text-[9px] font-semibold leading-none ${styles}`}>{label}</span>;
}

export function MarketingBentoBillingPreview() {
    return (
        <div className="w-full max-w-[240px] overflow-hidden rounded-md border border-[#e0e6ed] bg-white shadow-[0_2px_6px_rgba(0,0,0,0.04)]">
            <div className="flex items-center justify-between border-b border-[#e0e6ed] bg-[#f6f8fa] px-3 py-1.5">
                <span className="text-[9px] font-bold uppercase tracking-wide text-[#888ea8]">Billing</span>
                <span className="text-[9px] font-semibold text-[#888ea8]">$18,420.00</span>
            </div>
            <div className="space-y-0 divide-y divide-[#e0e6ed] text-[10px]">
                {(
                    [
                        { load: 'LD-23981', agent: 'MID', total: '$6,240', pill: 'invoiced' as const },
                        { load: 'LD-23964', agent: 'KCH', total: '$5,180', pill: 'ready' as const },
                        { load: 'LD-23940', agent: 'HEM', total: '$7,000', pill: 'paid' as const },
                    ] as const
                ).map((row) => (
                    <div key={row.load} className="relative flex items-center justify-between gap-2 px-3 py-2">
                        <span aria-hidden className={`absolute left-0 top-3 h-5 w-[3px] rounded-[2px] ${row.pill === 'paid' ? 'bg-[#00ab55]' : row.pill === 'ready' ? 'bg-[#e2a03f]' : 'bg-[#4361ee]'}`} />
                        <div className="ps-1.5">
                            <p className="font-bold text-[#0e1726]">{row.load}</p>
                            <p className="text-[#888ea8]">Agent {row.agent}</p>
                        </div>
                        <div className="text-right">
                            <p className="font-semibold tabular-nums text-[#0e1726]">{row.total}</p>
                            <MarketingInvoicePill label={row.pill === 'invoiced' ? 'Invoiced' : row.pill === 'ready' ? 'Ready' : 'Paid'} tone={row.pill} />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

export function MarketingBentoMailboxPreview() {
    const rows = [
        { unread: true, from: 'Dispatch', initial: 'D', subject: 'Rate con attached — LD-24018', attachment: true },
        { unread: true, from: 'Billing', initial: 'B', subject: 'Invoice ready for review', attachment: false },
        { unread: false, from: 'Operations', initial: 'O', subject: 'Weekly fleet summary', attachment: false },
    ];
    return (
        <div className="w-full max-w-[220px] overflow-hidden rounded-md border border-[#e0e6ed] bg-white shadow-[0_2px_6px_rgba(0,0,0,0.04)]">
            <div className="border-b border-[#e0e6ed] px-3 py-1.5 text-[9px] font-bold uppercase tracking-wide text-[#888ea8]">Inbox</div>
            <ul>
                {rows.map((row) => (
                    <li key={row.subject} className={`flex items-start gap-2 px-2.5 py-2 ${mailRowClass(row.unread)}`}>
                        {row.unread ? <span className={`${MAIL_UNREAD_DOT_CLASS} mt-1.5`} aria-hidden /> : <span className="mt-1.5 w-2 shrink-0" />}
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">{row.initial}</span>
                        <div className="min-w-0 flex-1">
                            <p className={`truncate text-[10px] ${mailSenderClass(row.unread)}`}>{row.from}</p>
                            <p className={`truncate text-[10px] ${mailSubjectClass(row.unread)}`}>{row.subject}</p>
                            {row.attachment ? (
                                <span className="mt-0.5 inline-flex items-center gap-1 text-[9px] font-semibold text-[#888ea8]">
                                    <span className="rounded bg-danger/10 px-1 py-0.5 text-[8px] font-bold text-danger">PDF</span>
                                    rate-confirmation.pdf
                                </span>
                            ) : null}
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export function MarketingBentoRlsPreview() {
    const roles = ['Owner', 'Dispatcher', 'Driver', 'Isolated Tenant'] as const;
    return (
        <div className="relative w-full max-w-[230px] rounded-2xl border border-[#e0e6ed] bg-white p-3.5 shadow-[0_2px_6px_rgba(0,0,0,0.04)]">
            <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#001C56] text-white">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <path d="M7 11V8a5 5 0 0110 0v3" />
                        <rect x="5" y="11" width="14" height="10" rx="2" />
                    </svg>
                </span>
                <div>
                    <p className="text-[11px] font-bold text-[#0e1726]">PostgreSQL RLS</p>
                    <p className="text-[9px] font-medium text-[#888ea8]">Row-level isolation per tenant</p>
                </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
                {roles.map((role) => (
                    <span key={role} className="rounded-full border border-[#e0e6ed] bg-[#f6f8fa] px-2 py-0.5 text-[9px] font-semibold text-[#506690]">
                        {role}
                    </span>
                ))}
            </div>
        </div>
    );
}

export function MarketingBentoBrunoPreview() {
    return (
        <div className="flex w-full max-w-[280px] items-end gap-3">
            <div className="relative h-[88px] w-[72px] shrink-0">
                <img src="/assets/images/bruno/bruno-stage1.png" alt="" width={72} height={88} className="h-full w-full object-contain object-bottom" decoding="async" />
            </div>
            <div className="min-w-0 flex-1 rounded-2xl border border-[#2889FE]/20 bg-gradient-to-br from-white to-[#2889FE]/10 p-3 shadow-sm">
                <p className="text-[10px] font-semibold text-[#2889FE]">Bruno</p>
                <p className="mt-0.5 text-[11px] font-semibold text-[#001C56]">Mark ready for billing</p>
                <p className="mt-1.5 rounded-xl bg-white px-2.5 py-2 text-[10px] leading-relaxed text-slate-600 shadow-sm">
                    Open <span className="font-semibold text-[#0e1726]">Loads</span> → Billing tab → attach POD, then{' '}
                    <span className="font-semibold text-primary">Mark ready</span>.
                </p>
            </div>
        </div>
    );
}

export function MarketingBrunoSpotlightVisual() {
    return (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-end sm:gap-5">
            <div className="relative h-[140px] w-[108px] shrink-0">
                <img
                    src="/assets/images/bruno/bruno-stage1.png"
                    alt="Bruno AI mascot"
                    width={108}
                    height={140}
                    className="h-full w-full object-contain object-bottom"
                    decoding="async"
                />
            </div>
            <div className="w-full min-w-0 rounded-2xl bg-white/95 p-4 text-[#001C56] shadow-lg">
                <p className="text-[11px] font-semibold text-slate-500">You asked</p>
                <p className="mt-1 text-sm font-medium">How do I send this load to billing?</p>
                <div className="mt-4 flex items-start gap-3 rounded-2xl bg-[#F8FAFC] p-3 text-sm leading-relaxed text-slate-700">
                    <div className="relative hidden h-12 w-10 shrink-0 sm:block">
                        <img src="/assets/images/bruno/bruno-stage1.png" alt="" width={40} height={48} className="h-full w-full object-contain" decoding="async" />
                    </div>
                    <div>
                        <p className="font-semibold text-[#2889FE]">Bruno</p>
                        <p className="mt-1">Open Loads → select the load → Billing tab → Mark ready once documents are attached.</p>
                    </div>
                </div>
            </div>
        </div>
    );
}