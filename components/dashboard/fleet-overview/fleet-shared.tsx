'use client';

import Dropdown from '@/components/dropdown';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconHorizontalDots from '@/components/icon/icon-horizontal-dots';
import { LOAD_STATUS_LABELS, type LoadStatus } from '@/lib/loads/dispatch';
import type { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { ReactNode } from 'react';

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

export function FleetDotsMenu({ items }: { items: string[] }) {
    return (
        <div className="dropdown">
            <Dropdown offset={[0, 5]} placement="bottom-end" btnClassName="hover:text-primary" button={<IconHorizontalDots className="h-5 w-5 text-black/70 hover:!text-primary dark:text-white/70" />}>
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

export function FleetPeriodButton({ label, variant = 'text' }: { label: string; variant?: 'text' | 'pill' }) {
    if (variant === 'pill') {
        return (
            <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg border border-[#E0E6ED] bg-white px-2.5 py-1 text-xs font-semibold text-[#506690] shadow-sm hover:text-primary dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-white-dark"
            >
                <span>{label}</span>
                <IconCaretDown className="h-3.5 w-3.5 opacity-70" />
            </button>
        );
    }
    return (
        <button type="button" className="inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-semibold text-[#888ea8] hover:text-primary">
            <span>{label}</span>
            <IconCaretDown className="h-3 w-3 opacity-80" />
        </button>
    );
}

export function FleetDeltaBadge({ label, tone }: { label: string; tone: 'primary' | 'success' }) {
    const className = tone === 'primary' ? 'bg-[#EAF0FF] text-[#4361EE] dark:bg-primary/20' : 'bg-[#E5F8EE] text-[#00AB55] dark:bg-success/20';
    return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold leading-4 tabular-nums ${className}`}>{label}</span>;
}

export function FleetOutlineLink({ href, children }: { href: string; children: ReactNode }) {
    return (
        <Link
            href={href}
            className="inline-flex items-center rounded-md border border-[#D5DEFB] bg-white px-3 py-1 text-xs font-semibold text-primary transition hover:bg-primary hover:text-white dark:bg-transparent"
        >
            {children}
        </Link>
    );
}

export function FleetSoftLink({ href, children }: { href: string; children: ReactNode }) {
    return (
        <Link href={href} className="inline-flex items-center rounded-md bg-[#EAF0FF] px-3 py-1 text-xs font-semibold text-primary transition hover:bg-primary hover:text-white dark:bg-primary/20">
            {children}
        </Link>
    );
}

export function FleetTruckIcon({ className = 'h-5 w-5' }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
            <path d="M3 6.5h10.5a1 1 0 0 1 1 1V16H3.5a1 1 0 0 1-1-1V7a.5.5 0 0 1 .5-.5Z" stroke="currentColor" strokeWidth="1.5" />
            <path d="M14.5 10h3.2a1 1 0 0 1 .8.4l2.3 3.1a1 1 0 0 1 .2.6V16h-6.5V10Z" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="7" cy="17.25" r="1.6" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="17.2" cy="17.25" r="1.6" stroke="currentColor" strokeWidth="1.5" />
        </svg>
    );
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
            return 'bg-[#FFF4E5] text-[#E2A03F] dark:bg-warning/20';
        case 'picked_up':
            return 'bg-info/15 text-info';
        case 'in_route':
            return 'bg-[#EAF0FF] text-[#4361EE] dark:bg-primary/20';
        case 'delivered':
            return 'bg-[#E5F8EE] text-[#00AB55] dark:bg-success/20';
        case 'settled':
            return 'bg-[#E6F8F6] text-[#14B8A6] dark:bg-[#14B8A6]/20';
        default:
            return 'bg-white-dark/10 text-white-dark';
    }
}

export function loadStatusAccent(status: LoadStatus): string {
    switch (status) {
        case 'booked':
            return '#E2A03F';
        case 'picked_up':
            return '#2196F3';
        case 'in_route':
            return '#4361EE';
        case 'delivered':
            return '#00AB55';
        case 'settled':
            return '#14B8A6';
        default:
            return '#E0E6ED';
    }
}

export function LoadStatusBadge({ status }: { status: LoadStatus }) {
    return (
        <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold leading-4 ${loadStatusBadgeClass(status)}`}>{LOAD_STATUS_LABELS[status]}</span>
    );
}

export function FleetIconTile({ children, tone, className = 'h-8 w-8' }: { children: ReactNode; tone: 'primary' | 'success' | 'danger' | 'warning'; className?: string }) {
    const toneClass =
        tone === 'primary' ? 'bg-[#EAF0FF] text-primary' : tone === 'success' ? 'bg-[#E5F8EE] text-success' : tone === 'danger' ? 'bg-[#FDECEE] text-danger' : 'bg-[#FFF6E8] text-warning';
    return <div className={`grid shrink-0 place-content-center rounded-xl ${toneClass} ${className}`}>{children}</div>;
}
