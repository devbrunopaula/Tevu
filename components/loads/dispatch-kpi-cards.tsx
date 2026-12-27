'use client';

import { loadsBoardKpis, type DispatchLoad } from '@/lib/loads/dispatch';
import type { WeekDefinition } from '@/lib/account/week-definition';
import { useMemo } from 'react';

function formatKpiMoney(cents: number | null): string {
    const amount = cents == null ? 0 : cents / 100;
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);
}

function KpiCard({
    label,
    value,
    detail,
    className = '',
}: {
    label: string;
    value: string;
    detail?: string;
    className?: string;
}) {
    return (
        <article className={`rounded-[6px] bg-white px-4 py-3 shadow-[0px_2px_6px_0px_rgba(0,0,0,0.04)] dark:bg-[#0e1726] md:min-h-[104px] md:px-5 md:py-4 ${className}`}>
            <p className="text-[13px] font-semibold text-[#888ea8]">{label}</p>
            <p className="mt-1 text-2xl font-bold leading-none text-[#0e1726] tabular-nums dark:text-white-light md:mt-2 md:text-[24px]">{value}</p>
            {detail ? <p className="mt-2 hidden text-xs text-[#888ea8] md:block">{detail}</p> : null}
        </article>
    );
}

export default function DispatchKpiCards({
    loads,
    weekDefinition,
    now,
}: {
    loads: DispatchLoad[];
    weekDefinition: WeekDefinition;
    now: Date;
}) {
    const kpis = useMemo(() => loadsBoardKpis(loads, now, weekDefinition), [loads, now, weekDefinition]);

    return (
        <div className="mb-4 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
            <KpiCard label="This Week" value={String(kpis.weekCount)} detail={formatKpiMoney(kpis.weekCents)} />
            <KpiCard label="This Month" value={String(kpis.monthCount)} detail={formatKpiMoney(kpis.monthCents)} />
            <KpiCard
                className="hidden md:block"
                label="Delivered"
                value={String(kpis.deliveredCount)}
                detail={`Awaiting settlement: ${kpis.awaitingSettlementCount}`}
            />
            <KpiCard className="hidden md:block" label="Settled" value={String(kpis.settledCount)} detail={formatKpiMoney(kpis.settledCents)} />
        </div>
    );
}
