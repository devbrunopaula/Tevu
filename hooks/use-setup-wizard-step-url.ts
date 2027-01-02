'use client';

import {
    SETUP_WIZARD_STEP_QUERY,
    clampSetupWizardStep,
    type SetupWizardHistoryState,
    type SetupWizardStep,
} from '@/lib/onboarding/setup-wizard-navigation';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

export function useSetupWizardStepUrl(open: boolean, maxReachable: SetupWizardStep, setStep: (step: SetupWizardStep) => void) {
    const pathname = usePathname() || '/';
    const searchParams = useSearchParams();
    const seededHistory = useRef(false);

    const buildUrl = useCallback(
        (nextStep: SetupWizardStep) => {
            const params = new URLSearchParams(searchParams.toString());
            params.set(SETUP_WIZARD_STEP_QUERY, String(nextStep));
            const query = params.toString();
            return query ? `${pathname}?${query}` : pathname;
        },
        [pathname, searchParams],
    );

    const writeHistoryStep = useCallback(
        (nextStep: SetupWizardStep, mode: 'push' | 'replace') => {
            if (typeof window === 'undefined') {
                return;
            }
            const url = buildUrl(nextStep);
            const state: SetupWizardHistoryState = { setupWizardStep: nextStep };
            if (mode === 'push') {
                window.history.pushState(state, '', url);
            } else {
                window.history.replaceState(state, '', url);
            }
        },
        [buildUrl],
    );

    const goToStep = useCallback(
        (next: SetupWizardStep, historyMode: 'push' | 'replace' = 'push', reachCap?: SetupWizardStep) => {
            const cap = reachCap ?? maxReachable;
            const clamped = clampSetupWizardStep(next, cap);
            setStep(clamped);
            writeHistoryStep(clamped, historyMode);
        },
        [maxReachable, setStep, writeHistoryStep],
    );

    useEffect(() => {
        if (!open) {
            seededHistory.current = false;
            return;
        }
        if (seededHistory.current) {
            return;
        }
        seededHistory.current = true;
        const fromUrl = clampSetupWizardStep(searchParams.get(SETUP_WIZARD_STEP_QUERY), maxReachable);
        setStep(fromUrl);
        writeHistoryStep(fromUrl, 'replace');
    }, [maxReachable, open, searchParams, setStep, writeHistoryStep]);

    useEffect(() => {
        if (!open) {
            return;
        }
        const onPopState = (event: PopStateEvent) => {
            const fromState = (event.state as SetupWizardHistoryState | null)?.setupWizardStep;
            const fromUrl = clampSetupWizardStep(new URLSearchParams(window.location.search).get(SETUP_WIZARD_STEP_QUERY), maxReachable);
            const target = fromState != null ? clampSetupWizardStep(fromState, maxReachable) : fromUrl;
            setStep(target);
        };
        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, [maxReachable, open, setStep]);

    return { goToStep, writeHistoryStep };
}