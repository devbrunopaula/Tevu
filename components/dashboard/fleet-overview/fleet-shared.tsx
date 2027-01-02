'use client';

import Dropdown from '@/components/dropdown';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconHorizontalDots from '@/components/icon/icon-horizontal-dots';
import { LOAD_STATUS_LABELS, type LoadStatus } from '@/lib/loads/dispatch';
import type { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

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

const periodTriggerClass = 'inline-flex items-center gap-1 whitespace-nowrap rounded-md py-0.5 text-xs font-semibold text-[#888ea8] hover:text-primary';

export function FleetPeriodButton({
    label,
    options,
    value,
    onChange,
    ariaLabel,
}: {
    label: string;
    options?: { value: string; label: string }[];
    value?: string;
    onChange?: (next: string) => void;
    ariaLabel?: string;
}) {
    const trigger = (
        <>
            <span>{label}</span>
            <IconCaretDown className="h-3 w-3 shrink-0 opacity-80" />
        </>
    );
    if (!options || !onChange) {
        return (
            <button type="button" className={periodTriggerClass}>
                {trigger}
            </button>
        );
    }
    return (
        <div className="dropdown inline-flex">
            <Dropdown
                offset={[0, 4]}
                placement="bottom-end"
                btnClassName={periodTriggerClass}
                closeOnContentClick
                ariaLabel={ariaLabel ?? label}
                button={trigger}
            >
                <ul className="!my-0 min-w-[140px]">
                    {options.map((option) => (
                        <li key={option.value}>
                            <button type="button" className={option.value === value ? '!text-primary' : ''} onClick={() => onChange(option.value)}>
                                {option.label}
                            </button>
                        </li>
                    ))}
                </ul>
            </Dropdown>
        </div>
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
    type: 'donut' | 'bar' | 'line' | 'area';
    chartKey: string;
    emptyLabel?: string;
}) {
    const slotRef = useRef<HTMLDivElement>(null);
    const [slotWidth, setSlotWidth] = useState(0);

    useEffect(() => {
        const element = slotRef.current;
        if (!element) {
            return;
        }
        const apply = () => {
            const next = Math.max(0, Math.floor(element.clientWidth));
            setSlotWidth((current) => (current === next ? current : next));
        };
        apply();
        const observer = new ResizeObserver(apply);
        observer.observe(element);
        window.addEventListener('orientationchange', apply);
        window.addEventListener('resize', apply);
        return () => {
            observer.disconnect();
            window.removeEventListener('orientationchange', apply);
            window.removeEventListener('resize', apply);
        };
    }, [ready, height, chartKey]);

    const sizedOptions: ApexOptions = {
        ...options,
        chart: {
            ...options.chart,
            redrawOnParentResize: true,
            redrawOnWindowResize: true,
        },
    };

    if (!ready) {
        return (
            <div ref={slotRef} className="fleet-chart-slot grid min-w-0 w-full max-w-full place-content-center overflow-hidden bg-white-light/30 dark:bg-dark dark:bg-opacity-[0.08]" style={{ minHeight: height }}>
                <TevuLoader size="sm" centered={false} label="Loading chart" />
            </div>
        );
    }
    const seriesHasValues =
        Array.isArray(series) &&
        series.some((entry) => {
            if (typeof entry === 'number') {
                return entry > 0;
            }
            if (Array.isArray(entry)) {
                return entry.some((value) => value > 0);
            }
            if (entry && typeof entry === 'object' && 'data' in entry && Array.isArray((entry as { data: unknown }).data)) {
                return ((entry as { data: number[] }).data ?? []).some((value) => value > 0);
            }
            return false;
        });

    if (emptyLabel && !seriesHasValues) {
        return (
            <div ref={slotRef} className="fleet-chart-slot flex min-w-0 w-full max-w-full items-center justify-center overflow-hidden text-xs text-white-dark" style={{ minHeight: height }}>
                {emptyLabel}
            </div>
        );
    }
    return (
        <div ref={slotRef} className="fleet-chart-slot min-w-0 w-full max-w-full overflow-hidden">
            {slotWidth > 0 ? (
                <ReactApexChart key={`${chartKey}-${slotWidth}`} series={series} options={sizedOptions} type={type} height={height} width={slotWidth} />
            ) : (
                <div className="grid place-content-center" style={{ minHeight: height }}>
                    <TevuLoader size="sm" centered={false} label="Loading chart" />
                </div>
            )}
        </div>
    );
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