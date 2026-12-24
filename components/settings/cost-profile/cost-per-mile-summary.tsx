'use client';

import IconInfoCircle from '@/components/icon/icon-info-circle';
import { TevuLoader } from '@/components/elements/tevu-loader';
import { formatMoneyPerMile, formatRateTier, formatSpreadPerMile } from '@/lib/cost-profile/calculations';
import type { CostProfileMetrics } from '@/lib/cost-profile/types';

type SummaryProps = {
    metrics: CostProfileMetrics;
    targetMarginPercent: number;
    canEdit: boolean;
    saving: boolean;
    saveLabel: string;
    onSave: () => void;
};

function sharePercent(part: number, whole: number): number {
    if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0 || part <= 0) {
        return 0;
    }
    return Math.max(0, Math.min(100, (part / whole) * 100));
}

export function CostPerMileSummary({ metrics, targetMarginPercent, canEdit, saving, saveLabel, onSave }: SummaryProps) {
    const total = metrics.breakEvenPerMile;
    const fixedShare = sharePercent(metrics.fixedPerMile, total);
    const fuelShare = sharePercent(metrics.fuelPerMile, total);
    const variableShare = sharePercent(metrics.variablePerMile, total);

    return (
        <aside className="panel border border-[#e0e6ed] p-4 shadow-[0_2px_3px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726] xl:sticky xl:top-24">
            <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#3b3f5c] dark:text-white-light">Cost Per Mile Summary</h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-bold text-success">
                    <span className="h-1.5 w-1.5 rounded-full bg-success" />
                    Live
                </span>
            </div>

            <p className="text-[12px] font-semibold text-white-dark">Break-Even Cost / Mile</p>
            <p className="mt-1 text-[32px] font-extrabold leading-none text-[#0e1726] dark:text-white-light">
                {formatRateTier(metrics.breakEvenPerMile)}
                <span className="ml-1 text-base font-bold text-white-dark">/ mi</span>
            </p>

            <div
                className="cpm-share-bar mt-4 flex h-2.5 overflow-hidden rounded-full bg-[#e0e6ed] dark:bg-[#1b2e4b]"
                style={{
                    ['--cpm-fixed' as string]: `${fixedShare}%`,
                    ['--cpm-fuel' as string]: `${fuelShare}%`,
                    ['--cpm-variable' as string]: `${variableShare}%`,
                }}
                aria-hidden
            >
                <span className="cpm-share-fixed bg-[#001C56] dark:bg-[#8aa4d6]" />
                <span className="cpm-share-fuel bg-[#2889FE]" />
                <span className="cpm-share-variable bg-[#475569]" />
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-md border border-[#e0e6ed] px-2 py-2 dark:border-[#1b2e4b]">
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-white-dark">
                        <span className="h-2 w-2 rounded-full bg-[#001C56] dark:bg-[#8aa4d6]" />
                        Fixed
                    </p>
                    <p className="mt-1 text-sm font-bold text-[#0e1726] dark:text-white-light">{formatMoneyPerMile(metrics.fixedPerMile)}</p>
                </div>
                <div className="rounded-md border border-[#e0e6ed] px-2 py-2 dark:border-[#1b2e4b]">
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-white-dark">
                        <span className="h-2 w-2 rounded-full bg-[#2889FE]" />
                        Fuel
                    </p>
                    <p className="mt-1 text-sm font-bold text-[#0e1726] dark:text-white-light">{formatMoneyPerMile(metrics.fuelPerMile)}</p>
                </div>
                <div className="rounded-md border border-[#e0e6ed] px-2 py-2 dark:border-[#1b2e4b]">
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-white-dark">
                        <span className="h-2 w-2 rounded-full bg-[#475569]" />
                        Variable
                    </p>
                    <p className="mt-1 text-sm font-bold text-[#0e1726] dark:text-white-light">{formatMoneyPerMile(metrics.variablePerMile)}</p>
                </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-md bg-[#f8fafc] px-3 py-2 dark:bg-[#1b2e4b]">
                    <p className="text-[11px] font-semibold text-white-dark">Monthly Total</p>
                    <p className="mt-1 text-sm font-bold text-[#0e1726] dark:text-white-light">${Math.round(metrics.monthlyTotal).toLocaleString('en-US')} / mo</p>
                </div>
                <div className="rounded-md bg-[#f8fafc] px-3 py-2 dark:bg-[#1b2e4b]">
                    <p className="text-[11px] font-semibold text-white-dark">Annual Total</p>
                    <p className="mt-1 text-sm font-bold text-[#0e1726] dark:text-white-light">${Math.round(metrics.annualTotal).toLocaleString('en-US')} / yr</p>
                </div>
            </div>

            <div className="mt-3 rounded-md border border-[#2889FE]/30 bg-[#2889FE]/5 px-3 py-3 dark:bg-[#2889FE]/10">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <p className="text-[12px] font-semibold text-[#2889FE]">Target Rate / Mile ({Math.round(targetMarginPercent)}% Margin)</p>
                        <p className="mt-1 text-[28px] font-extrabold leading-none text-[#2889FE]">
                            {formatRateTier(metrics.targetRatePerMile)}
                            <span className="ml-1 text-sm font-bold">/ mi</span>
                        </p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-success/15 px-2 py-1 text-[11px] font-bold text-success">{formatSpreadPerMile(metrics.profitSpreadPerMile)} profit</span>
                </div>
            </div>

            <div className="mt-4">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-white-dark">Profit Map Tiers</p>
                <ul className="space-y-2">
                    <li className="flex items-center justify-between rounded-md bg-success/10 px-3 py-2 text-[13px]">
                        <span className="flex items-center gap-2 font-semibold text-success">
                            <span className="h-2 w-2 rounded-full bg-success" />
                            Strong
                        </span>
                        <span className="font-bold text-success">≥ {formatMoneyPerMile(metrics.strongMinPerMile)}</span>
                    </li>
                    <li className="flex items-center justify-between rounded-md bg-warning/10 px-3 py-2 text-[13px]">
                        <span className="flex items-center gap-2 font-semibold text-warning">
                            <span className="h-2 w-2 rounded-full bg-warning" />
                            Average
                        </span>
                        <span className="font-bold text-warning">
                            {formatRateTier(metrics.averageMinPerMile)} – {formatRateTier(metrics.averageMaxPerMile)} / mi
                        </span>
                    </li>
                    <li className="flex items-center justify-between rounded-md bg-danger/10 px-3 py-2 text-[13px]">
                        <span className="flex items-center gap-2 font-semibold text-danger">
                            <span className="h-2 w-2 rounded-full bg-danger" />
                            Weak
                        </span>
                        <span className="font-bold text-danger">&lt; {formatMoneyPerMile(metrics.breakEvenPerMile)}</span>
                    </li>
                </ul>
            </div>

            <button
                type="button"
                className="btn mt-4 w-full bg-[#2889FE] text-white shadow-none hover:bg-[#1d74e0] disabled:opacity-60"
                disabled={!canEdit || saving}
                onClick={onSave}
            >
                {saving ? (
                    <TevuLoader size="sm" centered={false} label="Saving cost profile" />
                ) : (
                    <>
                        <span className="xl:hidden">Save Costs</span>
                        <span className="hidden xl:inline">{saveLabel}</span>
                    </>
                )}
            </button>
            <p className="mt-2 flex items-center gap-1.5 text-[12px] text-white-dark">
                <IconInfoCircle className="h-3.5 w-3.5" />
                Synced automatically to Profit Map
            </p>
        </aside>
    );
}
