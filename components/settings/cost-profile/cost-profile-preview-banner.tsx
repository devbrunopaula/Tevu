'use client';

import React from 'react';
import IconChartSquare from '@/components/icon/icon-chart-square';
import IconDollarSignCircle from '@/components/icon/icon-dollar-sign-circle';
import IconMapPin from '@/components/icon/icon-map-pin';
import { calculateCostProfileMetrics, formatMoneyPerMile, formatRateTier } from '@/lib/cost-profile/calculations';
import type { CostProfileRecord } from '@/lib/cost-profile/types';

export function CostProfilePreviewBanner({ profile }: { profile: CostProfileRecord }) {
    const metrics = calculateCostProfileMetrics(profile);
    const averageLabel = `${formatRateTier(metrics.averageMinPerMile)}–${formatRateTier(metrics.averageMaxPerMile)}/mi`;

    return (
        <div className="panel border border-[#e0e6ed] dark:border-[#1b2e4b] p-0 shadow-[0_2px_3px_rgba(0,0,0,0.04)]">
            <div className="relative overflow-hidden rounded-md">
                <div className="absolute bottom-0 left-0 top-0 w-1 bg-primary" aria-hidden />
                <div className="grid grid-cols-1 gap-0 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
                    <div className="space-y-1 border-[#e0e6ed] dark:border-[#1b2e4b] p-5 md:border-r">
                        <div className="flex items-start gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <IconDollarSignCircle className="h-5 w-5" />
                            </span>
                            <div>
                                <p className="text-[13px] font-semibold text-white-dark">Break-Even Cost/Mi</p>
                                <p className="text-2xl font-extrabold text-black dark:text-white-light">{formatMoneyPerMile(metrics.breakEvenPerMile)}</p>
                                <p className="text-[13px] text-white-dark">
                                    Fixed {formatRateTier(metrics.fixedPerMile)} + Variable {formatRateTier(metrics.variablePerMile)}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="hidden w-px bg-[#e0e6ed] dark:bg-[#1b2e4b] md:block" aria-hidden />

                    <div className="space-y-1 border-t border-[#e0e6ed] dark:border-[#1b2e4b] p-5 md:border-t-0 md:border-r">
                        <div className="flex items-start gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <IconChartSquare className="h-5 w-5" />
                            </span>
                            <div>
                                <p className="text-[13px] font-semibold text-white-dark">Target Rate/Mi</p>
                                <p className="text-2xl font-extrabold text-primary">{formatMoneyPerMile(metrics.targetRatePerMile)}</p>
                                <p className="text-[13px] text-white-dark">At {profile.targetMarginPercent}% target margin</p>
                            </div>
                        </div>
                    </div>

                    <div className="hidden w-px bg-[#e0e6ed] dark:bg-[#1b2e4b] md:block" aria-hidden />

                    <div className="border-t border-[#e0e6ed] dark:border-[#1b2e4b] p-5 md:border-t-0">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                    <IconMapPin className="h-5 w-5" />
                                </span>
                                <div>
                                    <p className="text-[13px] font-semibold text-white-dark">Profit Map Tiers</p>
                                    <ul className="mt-2 space-y-1.5 text-[13px]">
                                        <li className="flex flex-wrap items-center gap-2">
                                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-success" />
                                            <span className="font-bold text-black dark:text-white-light">≥ {formatMoneyPerMile(metrics.strongMinPerMile)}</span>
                                            <span className="hidden text-white-dark sm:inline">Strong</span>
                                        </li>
                                        <li className="flex flex-wrap items-center gap-2">
                                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-warning" />
                                            <span className="font-bold text-black dark:text-white-light">{averageLabel}</span>
                                            <span className="hidden text-white-dark sm:inline">Average</span>
                                        </li>
                                        <li className="flex flex-wrap items-center gap-2">
                                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-danger" />
                                            <span className="font-bold text-black dark:text-white-light">&lt; {formatMoneyPerMile(metrics.breakEvenPerMile)}</span>
                                            <span className="hidden text-white-dark sm:inline">Weak</span>
                                        </li>
                                    </ul>
                                    <p className="mt-3 text-[12px] font-semibold text-primary md:hidden">Used automatically by Profit Map</p>
                                </div>
                            </div>
                            <span className="hidden rounded-full bg-primary/10 px-3 py-1 text-[12px] font-bold text-primary md:inline-flex">Used automatically by Profit Map</span>
                        </div>
                    </div>
                </div>

            </div>
        </div>
    );
}