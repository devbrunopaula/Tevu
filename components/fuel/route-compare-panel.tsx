'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import { formatDriveDuration } from '@/lib/ifta/format';
import type { RouteCompareResult, RouteWaypoint, SavedTripSummary } from '@/lib/ifta/types';
import { OPENROUTESERVICE_CONFIG_CODE } from '@/lib/ifta/types';
import { useCallback, useMemo, useState } from 'react';

type CompareState =
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; result: RouteCompareResult };

type Props = {
    initialTrips: SavedTripSummary[];
    orsConfigured: boolean;
};

function kindLabel(kind: RouteWaypoint['kind']): string {
    switch (kind) {
        case 'origin':
            return 'Origin';
        case 'destination':
            return 'Destination';
        case 'fuel':
            return 'Fuel stop';
        default:
            return 'Stop';
    }
}

function MilesBar({ value, max }: { value: number; max: number }) {
    const width = max > 0 ? Math.min(100, (value / max) * 100) : 0;
    return (
        <div className="h-2 w-full min-w-[4rem] overflow-hidden rounded-full bg-white-dark/20 dark:bg-dark/40">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${width}%` }} />
        </div>
    );
}

export function RouteComparePanel({ initialTrips, orsConfigured }: Props) {
    const [trips] = useState(initialTrips);
    const [selectedId, setSelectedId] = useState(initialTrips[0]?.loadId ?? '');
    const [waypoints, setWaypoints] = useState<RouteWaypoint[]>(initialTrips[0]?.waypoints ?? []);
    const [compare, setCompare] = useState<CompareState>({ status: 'idle' });

    const selectedTrip = useMemo(() => trips.find((trip) => trip.loadId === selectedId) ?? null, [trips, selectedId]);

    const onTripChange = useCallback(
        (loadId: string) => {
            setSelectedId(loadId);
            const trip = trips.find((entry) => entry.loadId === loadId);
            setWaypoints(trip?.waypoints ?? []);
            setCompare({ status: 'idle' });
        },
        [trips],
    );

    const runCompare = useCallback(async () => {
        if (!selectedId) {
            setCompare({ status: 'error', message: 'Choose a saved trip first.' });
            return;
        }
        setCompare({ status: 'loading' });
        try {
            const response = await fetch('/api/ifta/route-compare', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ loadId: selectedId, waypoints }),
            });
            const payload = await response.json();
            if (!response.ok) {
                const message = typeof payload?.error === 'string' ? payload.error : 'Could not compare routes.';
                setCompare({ status: 'error', message });
                return;
            }
            setCompare({ status: 'ready', result: payload as RouteCompareResult });
        } catch {
            setCompare({ status: 'error', message: 'Could not compare routes. Check your connection and try again.' });
        }
    }, [selectedId, waypoints]);

    const maxStateMiles = useMemo(() => {
        if (compare.status !== 'ready') {
            return 1;
        }
        return Math.max(
            1,
            ...compare.result.delta.stateMileage.map((row) => Math.max(row.directMiles, row.multiStopMiles)),
        );
    }, [compare]);

    const configBanner = !orsConfigured ? (
        <div className="mb-5 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning dark:border-warning/50">
            <p className="font-semibold">Routing is not configured on this server</p>
            <p className="mt-1 text-white-dark">{OPENROUTESERVICE_CONFIG_CODE}. Comparisons stay disabled until routing is turned on.</p>
        </div>
    ) : null;

    return (
        <div className="space-y-5">
            {configBanner}

            <div className="panel">
                <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div className="flex-1">
                        <label htmlFor="saved-trip" className="mb-1 block text-sm font-semibold text-black dark:text-white-light">
                            Saved trip
                        </label>
                        <select
                            id="saved-trip"
                            className="form-select w-full"
                            value={selectedId}
                            onChange={(event) => onTripChange(event.target.value)}
                            disabled={trips.length === 0}
                        >
                            {trips.length === 0 ? <option value="">No saved trips yet</option> : null}
                            {trips.map((trip) => (
                                <option key={trip.loadId} value={trip.loadId}>
                                    {trip.label}
                                    {trip.stopCount > 0 ? ` (${trip.stopCount} stop${trip.stopCount === 1 ? '' : 's'})` : ''}
                                </option>
                            ))}
                        </select>
                    </div>
                    <button
                        type="button"
                        className="btn btn-primary shrink-0 text-white disabled:opacity-60"
                        disabled={!orsConfigured || !selectedId || compare.status === 'loading'}
                        onClick={() => void runCompare()}
                    >
                        {compare.status === 'loading' ? (
                            <span className="inline-flex items-center gap-2">
                                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-l-transparent" />
                                Comparing…
                            </span>
                        ) : (
                            'Compare Direct vs Multi-Stop'
                        )}
                    </button>
                </div>

                <div>
                    <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-white-dark">Address chain</h3>
                    {waypoints.length === 0 ? (
                        <p className="text-sm text-white-dark">Select a trip to preview its stops.</p>
                    ) : (
                        <ol className="space-y-2">
                            {waypoints.map((waypoint, index) => (
                                <li key={waypoint.id} className="rounded-md border border-white-dark/20 px-3 py-2 dark:border-dark/50">
                                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
                                        <span>
                                            {index + 1}. {kindLabel(waypoint.kind)}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-sm font-medium text-black dark:text-white-light">{waypoint.label}</p>
                                    <p className="text-sm text-white-dark">{waypoint.addressLine}</p>
                                </li>
                            ))}
                        </ol>
                    )}
                </div>
            </div>

            {compare.status === 'loading' ? <TevuLoader label="Calculating truck routes" /> : null}

            {compare.status === 'error' ? (
                <div className="panel border border-danger/30 text-danger">{compare.message}</div>
            ) : null}

            {compare.status === 'ready' ? (
                <>
                    <div className="grid gap-4 lg:grid-cols-3">
                        <div className="panel">
                            <p className="text-xs font-semibold uppercase tracking-wide text-white-dark">Direct route</p>
                            <h3 className="mt-1 text-lg font-bold text-black dark:text-white-light">No intermediate stops</h3>
                            <p className="mt-3 text-3xl font-bold text-primary">{compare.result.direct.totalMiles.toFixed(1)} mi</p>
                            <p className="mt-1 text-sm text-white-dark">{formatDriveDuration(compare.result.direct.durationSeconds)} est. drive</p>
                        </div>
                        <div className="panel">
                            <p className="text-xs font-semibold uppercase tracking-wide text-white-dark">Multi-stop route</p>
                            <h3 className="mt-1 text-lg font-bold text-black dark:text-white-light">With all stops</h3>
                            <p className="mt-3 text-3xl font-bold text-primary">{compare.result.multiStop.totalMiles.toFixed(1)} mi</p>
                            <p className="mt-1 text-sm text-white-dark">{formatDriveDuration(compare.result.multiStop.durationSeconds)} est. drive</p>
                        </div>
                        <div className="panel border border-primary/30 bg-primary/5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Delta</p>
                            <p className="mt-3 text-3xl font-bold text-primary">
                                {compare.result.delta.totalMiles >= 0 ? '+' : ''}
                                {compare.result.delta.totalMiles.toFixed(1)} mi
                            </p>
                            <p className="mt-1 text-sm text-white-dark">
                                {compare.result.delta.extraStatesCrossed > 0
                                    ? `${compare.result.delta.extraStatesCrossed} extra state${compare.result.delta.extraStatesCrossed === 1 ? '' : 's'} on multi-stop`
                                    : 'Same states crossed'}
                            </p>
                        </div>
                    </div>

                    <div className="panel overflow-x-auto">
                        <h3 className="mb-4 text-lg font-semibold text-black dark:text-white-light">State-by-state mileage</h3>
                        <table className="w-full min-w-[640px] text-left text-sm">
                            <thead>
                                <tr className="border-b border-white-dark/20 text-white-dark dark:border-dark/50">
                                    <th className="pb-2 pr-4 font-semibold">State</th>
                                    <th className="pb-2 pr-4 font-semibold">Direct</th>
                                    <th className="pb-2 pr-4 font-semibold">Multi-stop</th>
                                    <th className="pb-2 pr-4 font-semibold">Difference</th>
                                    <th className="pb-2 font-semibold">Share</th>
                                </tr>
                            </thead>
                            <tbody>
                                {compare.result.delta.stateMileage.map((row) => (
                                    <tr key={row.stateCode} className="border-b border-white-dark/10 dark:border-dark/30">
                                        <td className="py-3 pr-4 font-medium text-black dark:text-white-light">
                                            {row.stateName} ({row.stateCode})
                                        </td>
                                        <td className="py-3 pr-4">{row.directMiles.toFixed(1)} mi</td>
                                        <td className="py-3 pr-4">{row.multiStopMiles.toFixed(1)} mi</td>
                                        <td className="py-3 pr-4">
                                            <span className={row.difference > 0.05 ? 'text-warning' : row.difference < -0.05 ? 'text-success' : ''}>
                                                {row.difference >= 0 ? '+' : ''}
                                                {row.difference.toFixed(1)} mi
                                            </span>
                                        </td>
                                        <td className="py-3">
                                            <div className="flex max-w-xs items-center gap-2">
                                                <MilesBar value={row.multiStopMiles} max={maxStateMiles} />
                                                <span className="w-12 text-xs text-white-dark">{row.multiStopMiles.toFixed(0)}</span>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            ) : null}

            {!selectedTrip && trips.length > 0 ? (
                <p className="text-sm text-white-dark">Pick a saved trip to preview stops and run a comparison.</p>
            ) : null}
        </div>
    );
}