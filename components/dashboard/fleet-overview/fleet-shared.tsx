'use client';

import Dropdown from '@/components/dropdown';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconHorizontalDots from '@/components/icon/icon-horizontal-dots';
import { LOAD_STATUS_LABELS, type LoadStatus } from '@/lib/loads/dispatch';
import type { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

export function FleetDotsMenu({ items }: { items: string[] }) {
    return (
        <div className="dropdown">
            <Dropdown
                offset={[0, 5]}
                placement="bottom-end"
                btnClassName="hover:text-primary"
                button={
                    <span className="grid h-7 w-[34px] place-content-center rounded-md bg-[#f6f8fa] text-black/70 hover:text-primary dark:bg-[#1b2e4b] dark:text-white/70">
                        <IconHorizontalDots className="h-4 w-4" />
                    </span>
                }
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
        <button type="button" className="inline-flex items-center gap-1 rounded-md py-0.5 text-xs font-semibold text-[#888ea8] hover:text-primary">
            <span>{label}</span>
            <IconCaretDown className="h-3 w-3 opacity-80" />
        </button>
    );
}

export function FleetDeltaBadge({ label, tone }: { label: string; tone: 'primary' | 'success' }) {
    const className = tone === 'primary' ? 'bg-primary-light text-primary' : 'bg-success-light text-success';
    return <span className={`inline-flex h-5 items-center rounded px-2 text-[11px] font-semibold tabular-nums leading-none ${className}`}>{label}</span>;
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
            return 'bg-warning-light text-warning';
        case 'picked_up':
            return 'bg-info-light text-info';
        case 'in_route':
            return 'bg-primary-light text-primary';
        case 'delivered':
            return 'bg-success-light text-success';
        case 'settled':
            return 'bg-[#e0f2f1] text-[#009688]';
        default:
            return 'bg-white-dark/10 text-white-dark';
    }
}

export function loadStatusBarClass(status: LoadStatus): string {
    switch (status) {
        case 'booked':
            return 'bg-warning';
        case 'picked_up':
            return 'bg-info';
        case 'in_route':
            return 'bg-primary';
        case 'delivered':
            return 'bg-success';
        case 'settled':
            return 'bg-[#009688]';
        default:
            return 'bg-white-dark';
    }
}

export function LoadStatusBadge({ status }: { status: LoadStatus }) {
    return <span className={`badge my-0 border-0 px-2 py-0.5 text-[11px] font-semibold ${loadStatusBadgeClass(status)}`}>{LOAD_STATUS_LABELS[status]}</span>;
}