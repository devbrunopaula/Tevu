'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import type { FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { formatCents, formatRpm } from '@/lib/ratecon-parser';
import type { IRootState } from '@/store';
import type { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { FleetDotsMenu } from './fleet-shared';

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

function sparklineOptions(color: string, valueFormatter: (value: number) => string): ApexOptions {
    return {
        chart: {
            type: 'line',
            fontFamily: 'Nunito, sans-serif',
            sparkline: { enabled: true },
            toolbar: { show: false },
            dropShadow: { enabled: true, top: 1, left: 1, blur: 3, color, opacity: 0.4 },
        },
        stroke: { curve: 'smooth', width: 2 },
        colors: [color],
        grid: { padding: { top: 5, bottom: 5, left: 5, right: 5 } },
        tooltip: {
            marker: { show: false },
            x: { show: false },
            y: { formatter: (value) => valueFormatter(Number(value)) },
        },
    };
}

function Sparkline({ ready, values, color, emptyLabel, valueFormatter }: { ready: boolean; values: number[]; color: string; emptyLabel: string; valueFormatter: (value: number) => string }) {
    if (!ready) {
        return (
            <div className="grid place-content-center" style={{ minHeight: 58 }}>
                <TevuLoader size="sm" centered={false} label="Loading chart" />
            </div>
        );
    }
    if (values.length === 0) {
        return (
            <div className="flex items-center text-xs font-semibold text-white-dark" style={{ minHeight: 58 }}>
                {emptyLabel}
            </div>
        );
    }
    return <ReactApexChart type="line" height={58} width="100%" series={[{ name: 'Value', data: values }]} options={sparklineOptions(color, valueFormatter)} />;
}

export default function FleetStatistics({ metrics }: { metrics: FleetOverviewMetrics }) {
    const [ready, setReady] = useState(false);
    const isDark = useSelector((state: IRootState) => state.themeConfig.theme === 'dark' || state.themeConfig.isDarkMode);
    useEffect(() => {
        setReady(true);
    }, []);

    const rpm = metrics.statistics.avgRpm;
    const fuel = metrics.statistics.fuelCostCents;
    const rpmLabel = rpm == null ? '$0.00 / mi' : formatRpm(rpm);
    const fuelLabel = fuel == null || fuel === 0 ? '$0.00' : formatCents(fuel);

    return (
        <div className="panel flex h-full min-h-[280px] flex-col !rounded-2xl">
            <div className="mb-5 flex items-center justify-between dark:text-white-light">
                <h5 className="text-lg font-semibold">Statistics</h5>
                <FleetDotsMenu items={['This week', 'Last week', 'This month', 'Last month']} />
            </div>
            <div className={`grid flex-1 content-start grid-cols-2 gap-4 text-sm font-bold sm:gap-8 ${isDark ? 'text-white-dark' : 'text-[#515365]'}`}>
                <div>
                    <div>Rate Per Mile</div>
                    <div className="text-xs font-semibold text-[#888ea8]">Avg RPM</div>
                    <div className="text-lg text-[#f8538d]">{rpmLabel}</div>
                    <div className="mt-2 overflow-hidden">
                        <Sparkline
                            ready={ready}
                            values={metrics.statistics.rpmSparkline}
                            color="#009688"
                            emptyLabel="No settled miles this month"
                            valueFormatter={(value) => `$${value.toFixed(2)} / mi`}
                        />
                    </div>
                </div>
                <div>
                    <div>Fuel Cost</div>
                    <div className="text-xs font-semibold text-[#888ea8]">This month</div>
                    <div className="text-lg text-[#f8538d]">{fuelLabel}</div>
                    <div className="mt-2 overflow-hidden">
                        <Sparkline
                            ready={ready}
                            values={metrics.statistics.fuelSparkline}
                            color="#e2a03f"
                            emptyLabel="No fuel cost this month"
                            valueFormatter={(value) => formatCents(Math.round(value * 100))}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}
