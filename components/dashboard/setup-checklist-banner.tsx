'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type ChecklistPayload = {
    pending: string[];
    pendingLabels?: string[];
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

    if (!state?.showBanner || !state.ctaHref) {
        return null;
    }

    const labels = state.pendingLabels ?? state.pending;

    return (
        <div className="border-b border-primary/20 bg-primary/10 px-4 py-3 dark:bg-primary/15" data-setup-checklist-banner>
            <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <p className="text-sm font-bold text-black dark:text-white-light">Finish setting up your account</p>
                    <ul className="mt-1 list-inside list-disc text-sm text-white-dark">
                        {labels.slice(0, 4).map((label) => (
                            <li key={label}>{label}</li>
                        ))}
                    </ul>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link href={state.ctaHref} className="btn btn-primary btn-sm">
                        Continue setup
                    </Link>
                    <button type="button" className="btn btn-outline-primary btn-sm" disabled={dismissing} onClick={() => void dismissToday()}>
                        Dismiss for today
                    </button>
                </div>
            </div>
        </div>
    );
}