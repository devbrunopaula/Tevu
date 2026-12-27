import {
    MarketingBentoBillingPreview,
    MarketingBentoBrunoPreview,
    MarketingBentoLoadsPreview,
    MarketingBentoMailboxPreview,
    MarketingBentoProfitDashboardPreview,
    MarketingBentoProfitMapPreview,
    MarketingBentoRateCostPreview,
    MarketingBentoRlsPreview,
} from '@/components/marketing/marketing-bento-previews';
import type { ReactNode } from 'react';

function BentoShell({ title, body, className, children }: { title: string; body: string; className?: string; children: ReactNode }) {
    return (
        <li className={`relative flex flex-col overflow-hidden rounded-3xl border border-slate-200/70 bg-[#F8FAFC] p-7 ${className ?? ''}`}>
            <div className="relative z-10 max-w-md">
                <h3 className="text-base font-semibold tracking-tight text-[#001C56]">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
            </div>
            <div className="relative mt-6 flex flex-1 items-end justify-center">{children}</div>
        </li>
    );
}

const FEATURES = [
    {
        title: 'Profit Dashboard',
        body: 'Fleet overview with live KPIs so owners and dispatchers see margin and utilization at a glance.',
        className: 'md:col-span-4 lg:col-span-4 min-h-[280px]',
        art: <MarketingBentoProfitDashboardPreview />,
    },
    {
        title: 'Rate & cost per mile',
        body: 'Track lane-level revenue against your cost profiles to know which freight actually pays.',
        className: 'md:col-span-2 lg:col-span-2 min-h-[220px]',
        art: <MarketingBentoRateCostPreview />,
    },
    {
        title: 'U.S. profit map',
        body: 'Visualize load profitability across states and regions on an interactive U.S. map.',
        className: 'md:col-span-3 lg:col-span-3 min-h-[200px]',
        art: <MarketingBentoProfitMapPreview />,
    },
    {
        title: 'Loads & rate confirmations',
        body: 'Import rate confirmation PDFs, build loads, and keep dispatch data in one workspace.',
        className: 'md:col-span-3 lg:col-span-3 min-h-[200px]',
        art: <MarketingBentoLoadsPreview />,
    },
    {
        title: 'Billing, reports & history',
        body: 'Invoice-ready billing views, operational reports, and searchable load history.',
        className: 'md:col-span-3 lg:col-span-3 min-h-[180px]',
        art: <MarketingBentoBillingPreview />,
    },
    {
        title: 'Mailbox',
        body: 'Carrier mailbox for operational email without leaving the TMS.',
        className: 'md:col-span-3 lg:col-span-3 min-h-[180px]',
        art: <MarketingBentoMailboxPreview />,
    },
    {
        title: 'Multi-tenant isolation',
        body: 'PostgreSQL row-level security keeps each carrier’s data isolated in the cloud.',
        className: 'md:col-span-2 lg:col-span-2 min-h-[200px]',
        art: <MarketingBentoRlsPreview />,
    },
    {
        title: 'Bruno AI',
        body: 'Screen-aware in-app workflow guidance that helps your team complete tasks in Tevu.',
        className: 'md:col-span-4 lg:col-span-4 min-h-[200px]',
        art: <MarketingBentoBrunoPreview />,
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