'use client';

import Dropdown from '@/components/dropdown';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconHorizontalDots from '@/components/icon/icon-horizontal-dots';
import { LOAD_STATUS_LABELS, type LoadStatus } from '@/lib/loads/dispatch';
import type { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

export function FleetDotsMenu({ items }: { items: string[] }) {
    return (
        <div className="dropdown">
            <Dropdown
                offset={[0, 5]}
                placement="bottom-end"
                btnClassName="hover:text-primary"
                button={<IconHorizontalDots className="h-5 w-5 text-black/70 hover:!text-primary dark:text-white/70" />}
            >
                <ul>
                    {items.map((item) => (
                        <li key={item}>
                            <button type="button">{item}</button>
                        </li>
                    ))}
                </ul>
            </Dropdown>
        </div>
    );
}

export function FleetPeriodButton({ label }: { label: string }) {
    return (
        <button type="button" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-white-dark hover:text-primary">
            <span>{label}</span>
            <IconCaretDown className="h-3.5 w-3.5 opacity-70" />
        </button>
    );
}

export function FleetDeltaBadge({ label, tone }: { label: string; tone: 'primary' | 'success' }) {
    const className =
        tone === 'primary'
            ? 'bg-primary/10 text-primary dark:bg-primary/20'
            : 'bg-success/10 text-success dark:bg-success/20';
    return <span className={`rounded px-1.5 py-0.5 text-xs font-bold tabular-nums ${className}`}>{label}</span>;
}

export function FleetPanelLoader({ label }: { label: string }) {
    return (
        <div className="grid min-h-[120px] place-content-center py-8">
            <TevuLoader label={label} />
        </div>
    );
}

export function FleetChartSlot({
    ready,
    height,
    series,
    options,
    type,
    chartKey,
    emptyLabel,
}: {
    ready: boolean;
    height: number;
    series: ApexOptions['series'];
    options: ApexOptions;
    type: 'donut' | 'bar' | 'line';
    chartKey: string;
    emptyLabel?: string;
}) {
    if (!ready) {
        return (
            <div className="grid place-content-center bg-white-light/30 dark:bg-dark dark:bg-opacity-[0.08]" style={{ minHeight: height }}>
                <TevuLoader size="sm" centered={false} label="Loading chart" />
            </div>
        );
    }
    if (emptyLabel && (!series || (Array.isArray(series) && series.every((entry) => (Array.isArray(entry) ? entry.length === 0 : !entry))))) {
        return (
            <div className="flex items-center justify-center text-xs text-white-dark" style={{ minHeight: height }}>
                {emptyLabel}
            </div>
        );
    }
    return <ReactApexChart key={chartKey} series={series} options={options} type={type} height={height} width="100%" />;
}

export function loadStatusBadgeClass(status: LoadStatus): string {
    switch (status) {
        case 'booked':
            return 'bg-warning/15 text-warning';
        case 'picked_up':
            return 'bg-info/15 text-info';
        case 'in_route':
            return 'bg-primary/15 text-primary';
        case 'delivered':
            return 'bg-success/15 text-success';
        case 'settled':
            return 'bg-secondary/15 text-secondary';
        default:
            return 'bg-white-dark/10 text-white-dark';
    }
}

export function LoadStatusBadge({ status }: { status: LoadStatus }) {
    return <span className={`badge border-0 font-semibold ${loadStatusBadgeClass(status)}`}>{LOAD_STATUS_LABELS[status]}</span>;
}

export function FleetIconTile({ children, tone }: { children: ReactNode; tone: 'primary' | 'success' | 'danger' | 'warning' }) {
    const toneClass =
        tone === 'primary'
            ? 'bg-primary/10 text-primary'
            : tone === 'success'
              ? 'bg-success/10 text-success'
              : tone === 'danger'
                ? 'bg-danger/10 text-danger'
                : 'bg-warning/10 text-warning';
    return <div className={`grid h-11 w-11 place-content-center rounded-full ${toneClass}`}>{children}</div>;
}