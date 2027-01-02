'use client';

import {
    FLEET_DASHBOARD_DEFAULT_PERIOD,
    FLEET_DASHBOARD_PERIOD_LABELS,
    FLEET_DASHBOARD_PERIOD_STORAGE_KEY,
    FLEET_DASHBOARD_PERIODS,
    type FleetDashboardPeriod,
} from '@/lib/time/tenant-timezone';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { FleetPeriodButton } from './fleet-shared';

const PeriodContext = createContext<{
    period: FleetDashboardPeriod;
    setPeriod: (period: FleetDashboardPeriod) => void;
} | null>(null);

function readStoredPeriod(): FleetDashboardPeriod {
    if (typeof window === 'undefined') {
        return FLEET_DASHBOARD_DEFAULT_PERIOD;
    }
    try {
        const raw = window.localStorage.getItem(FLEET_DASHBOARD_PERIOD_STORAGE_KEY);
        if (raw && (FLEET_DASHBOARD_PERIODS as readonly string[]).includes(raw)) {
            return raw as FleetDashboardPeriod;
        }
    } catch {
        /* ignore */
    }
    return FLEET_DASHBOARD_DEFAULT_PERIOD;
}

export function FleetDashboardPeriodProvider({ children }: { children: ReactNode }) {
    const [period, setPeriodState] = useState<FleetDashboardPeriod>(FLEET_DASHBOARD_DEFAULT_PERIOD);

    useEffect(() => {
        setPeriodState(readStoredPeriod());
    }, []);

    const setPeriod = useCallback((next: FleetDashboardPeriod) => {
        setPeriodState(next);
        try {
            window.localStorage.setItem(FLEET_DASHBOARD_PERIOD_STORAGE_KEY, next);
        } catch {
            /* ignore */
        }
    }, []);

    const value = useMemo(() => ({ period, setPeriod }), [period, setPeriod]);
    return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

export function useFleetDashboardPeriod() {
    const ctx = useContext(PeriodContext);
    if (!ctx) {
        return { period: FLEET_DASHBOARD_DEFAULT_PERIOD, setPeriod: () => {} };
    }
    return ctx;
}

const HEADER_OPTIONS = FLEET_DASHBOARD_PERIODS.map((value) => ({ value, label: FLEET_DASHBOARD_PERIOD_LABELS[value] }));

export function FleetDashboardPeriodPicker({ className }: { className?: string }) {
    const { period, setPeriod } = useFleetDashboardPeriod();
    return (
        <div className={className}>
            <FleetPeriodButton
                label={FLEET_DASHBOARD_PERIOD_LABELS[period]}
                value={period}
                options={HEADER_OPTIONS}
                ariaLabel="Dashboard period"
                onChange={(next) => {
                    if ((FLEET_DASHBOARD_PERIODS as readonly string[]).includes(next)) {
                        setPeriod(next as FleetDashboardPeriod);
                    }
                }}
            />
        </div>
    );
}