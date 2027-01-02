'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type ChecklistStep = {
    item: string;
    label: string;
    href: string;
};

type ChecklistPayload = {
    pending: string[];
    pendingLabels?: string[];
    pendingSteps?: ChecklistStep[];
    completedCount?: number;
    totalCount?: number;
    showBanner: boolean;
    showSetupDot: boolean;
    ctaHref: string | null;
};

export function SetupChecklistBanner() {
    const [state, setState] = useState<ChecklistPayload | null>(null);
    const [dismissing, setDismissing] = useState(false);

    const refresh = useCallback(async () => {
        const response = await fetch('/api/setup/checklist', { cache: 'no-store' });
        if (!response.ok) {
            return;
        }
        const payload = (await response.json()) as ChecklistPayload;
        setState(payload);
    }, []);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    const dismissToday = async () => {
        setDismissing(true);
        try {
            const response = await fetch('/api/setup/checklist', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ action: 'dismiss_banner' }),
            });
            if (response.ok) {
                await refresh();
            }
        } finally {
            setDismissing(false);
        }
    };

    const steps =
        state?.pendingSteps ??
        (state?.pendingLabels ?? state?.pending ?? []).map((label, index) => ({
            item: state?.pending?.[index] ?? label,
            label,
            href: state?.ctaHref ?? '/?setup=checklist',
        }));

    if (!state?.showBanner || steps.length === 0) {
        return null;
    }

    const completedCount = state.completedCount ?? 0;
    const totalCount = state.totalCount ?? Math.max(completedCount + steps.length, steps.length);
    const progressPercent = totalCount > 0 ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 0;

    return (
        <div className="border-b border-primary/20 bg-primary/10 px-4 py-3 dark:bg-primary/15" data-setup-checklist-banner>
            <div className="mx-auto flex max-w-6xl flex-col gap-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-black dark:text-white-light">Finish setting up your account</p>
                        <p className="mt-1 text-sm text-white-dark" data-setup-checklist-progress>
                            <span className="font-semibold text-black dark:text-white-light">
                                {completedCount} of {totalCount}
                            </span>{' '}
                            complete
                        </p>
                        <div
                            className="mt-2 h-2 w-full max-w-md overflow-hidden rounded-full bg-white-light/80 dark:bg-dark/50"
                            data-setup-checklist-progress-bar
                            role="progressbar"
                            aria-valuenow={completedCount}
                            aria-valuemin={0}
                            aria-valuemax={totalCount}
                        >
                            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progressPercent}%` }} />
                        </div>
                    </div>
                    <button
                        type="button"
                        className="btn btn-outline-primary btn-sm shrink-0 self-start"
                        disabled={dismissing}
                        onClick={() => void dismissToday()}
                    >
                        Dismiss for today
                    </button>
                </div>
                <div className="flex flex-wrap gap-2" data-setup-checklist-step-links>
                    {steps.map((step) => (
                        <Link key={step.item} href={step.href} className="btn btn-primary btn-sm">
                            {step.label}
                        </Link>
                    ))}
                </div>
            </div>
        </div>
    );
}