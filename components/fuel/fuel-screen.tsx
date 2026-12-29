'use client';

import { DieselPriceMapTab } from '@/components/fuel/diesel-price-map-tab';
import { TevuLoader } from '@/components/elements/tevu-loader';
import { formatLastSynced } from '@/lib/fuel/diesel-price-view';
import { StateMileageTable } from '@/components/integrations/motive-live-panels';
import { FuelLogPanel, type FuelLogRow } from '@/components/fuel/fuel-log-panel';
import { MotiveSyncNote } from '@/components/integrations/motive-sync-badge';
import type { DieselPriceSnapshot } from '@/lib/fuel/state-diesel-types';
import type { StateMileageRow } from '@/lib/integrations/motive/live';
import Link from 'next/link';
import { toast } from '@/lib/ui/toast';
import { useMemo, useState } from 'react';

export type FuelTabId = 'fuel' | 'mileage' | 'imports' | 'diesel-map' | 'map-helper';

const TABS: { id: FuelTabId; desktop: string; mobile: string }[] = [
    { id: 'fuel', desktop: 'Fuel', mobile: 'Fuel' },
    { id: 'mileage', desktop: 'Mileage Report', mobile: 'Mileage' },
    { id: 'imports', desktop: 'Fuel Card Imports', mobile: 'Imports' },
    { id: 'diesel-map', desktop: 'Diesel Price Map', mobile: 'Price Map' },
    { id: 'map-helper', desktop: 'Smart IFTA Map', mobile: 'IFTA Map' },
];

export function FuelScreen({
    snapshot: initialSnapshot,
    stateMileage = [],
    fuelRows = [],
    fuelLocked = false,
    iftaLocked = false,
}: {
    snapshot: DieselPriceSnapshot;
    stateMileage?: StateMileageRow[];
    fuelRows?: FuelLogRow[];
    fuelLocked?: boolean;
    iftaLocked?: boolean;
}) {
    const [tab, setTab] = useState<FuelTabId>('fuel');
    const [snapshot, setSnapshot] = useState(initialSnapshot);
    const [refreshing, setRefreshing] = useState(false);
    const [refreshNote, setRefreshNote] = useState<string | null>(null);
    const active = useMemo(() => TABS.find((item) => item.id === tab) ?? TABS[3], [tab]);
    const dieselTab = tab === 'diesel-map';

    async function refresh() {
        if (refreshing) {
            return;
        }
        setRefreshing(true);
        setRefreshNote(null);
        try {
            const response = await fetch('/api/fuel/diesel-prices/sync', { method: 'POST' });
            const body = (await response.json()) as { snapshot?: DieselPriceSnapshot; message?: string };
            if (body.snapshot) {
                setSnapshot(body.snapshot);
            }
            if (!response.ok || body.message) {
                const message = body.message ?? 'Could not refresh diesel prices.';
                setRefreshNote(message);
                toast.error(message);
                return;
            }
            toast.success('Diesel prices updated');
        } catch {
            const message = 'Diesel prices are unavailable right now.';
            setRefreshNote(message);
            toast.error(message);
        } finally {
            setRefreshing(false);
        }
    }

    return (
        <div>
          <div className="tevu-page-header tevu-page-header-tabs">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <ul className="tevu-page-breadcrumb">
                        <li>
                            <Link href="/" className="text-primary hover:underline">
                                Dashboard
                            </Link>
                        </li>
                        <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                            <span className="text-white-dark">Fuel</span>
                        </li>
                    </ul>
                    <h1 className="tevu-page-title">Fuel</h1>
                    <p className="mt-2 hidden text-[13px] font-normal text-[#888ea8] dark:text-[#a0a8c0] lg:block">
                        Daily fuel log, mileage report, fuel card imports and diesel price map
                    </p>
                </div>
                {dieselTab ? (
                    <div className="mt-1 hidden items-center gap-2 lg:flex">
                        <p className="text-[12px] font-semibold text-[#888ea8] dark:text-[#a0a8c0]">{formatLastSynced(snapshot.syncedAt, 'desktop')}</p>
                        <RefreshButton refreshing={refreshing} onClick={() => void refresh()} />
                    </div>
                ) : null}
            </div>

            <div className="hidden border-b border-[#e0e6ed] dark:border-[#1b2e4b] lg:flex" role="tablist" aria-label="Fuel sections">
                {TABS.map((item) => {
                    const selected = item.id === tab;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            className={`relative mr-[44px] pb-3 text-[15px] last:mr-0 ${selected ? 'font-bold text-primary' : 'font-semibold text-[#888ea8]'}`}
                            onClick={() => {
                                if (item.id === 'map-helper') {
                                    window.location.assign('/ifta/map-helper');
                                    return;
                                }
                                setTab(item.id);
                            }}
                        >
                            {item.desktop}
                            {selected ? <span className="absolute bottom-0 left-[-4px] h-[3px] w-[calc(100%+8px)] rounded-[2px] bg-primary" /> : null}
                        </button>
                    );
                })}
            </div>

            <div className="flex gap-2 overflow-x-auto lg:hidden" role="tablist" aria-label="Fuel sections">
                {TABS.map((item) => {
                    const selected = item.id === tab;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            className={`h-9 shrink-0 rounded-[18px] px-3 text-[14px] ${selected ? 'bg-primary font-bold text-white' : 'border border-[#e0e6ed] bg-white font-semibold text-[#888ea8] dark:border-[#1b2e4b] dark:bg-black'}`}
                            onClick={() => {
                                if (item.id === 'map-helper') {
                                    window.location.assign('/ifta/map-helper');
                                    return;
                                }
                                setTab(item.id);
                            }}
                        >
                            {item.mobile}
                        </button>
                    );
                })}
            </div>
          </div>

            {dieselTab ? (
                <div className="mt-2.5 flex items-center gap-2 lg:hidden">
                    <p className="text-[12px] font-semibold text-[#888ea8] dark:text-[#a0a8c0]">{formatLastSynced(snapshot.syncedAt, 'mobile')}</p>
                    <RefreshButton refreshing={refreshing} onClick={() => void refresh()} />
                </div>
            ) : null}
            {refreshNote && dieselTab ? <p className="mt-1 text-[11px] text-[#888ea8] lg:text-right">{refreshNote}</p> : null}

            <div key={active.id}>
                {tab === 'fuel' ? <FuelLogPanel rows={fuelRows} fuelLocked={fuelLocked} /> : null}
                {tab === 'mileage' ? (
                    <div>
                        <StateMileageTable rows={stateMileage} />
                        <MotiveSyncNote locked={iftaLocked} />
                        <div className="mt-3 flex flex-wrap gap-2">
                            <Link href="/ifta/state-mileage" className="btn btn-outline-primary btn-sm">
                                State Mileage Report
                            </Link>
                            <Link href="/ifta" className="btn btn-outline-primary btn-sm">
                                IFTA Report
                            </Link>
                            <Link href="/ifta/filing" className="btn btn-outline-primary btn-sm">
                                Quarterly Filing
                            </Link>
                        </div>
                    </div>
                ) : null}
                {tab === 'imports' ? (
                    <div className="panel">
                        <h2 className="text-lg font-semibold text-black dark:text-white-light">Fuel Card Imports</h2>
                        {fuelLocked ? (
                            <button type="button" className="btn btn-outline-primary btn-sm mt-4" disabled>
                                Import fuel card file
                            </button>
                        ) : (
                            <p className="mt-2 text-white-dark">Imported fuel card lines will appear here once a file is connected.</p>
                        )}
                        <MotiveSyncNote locked={fuelLocked} />
                    </div>
                ) : null}
                {tab === 'diesel-map' ? <DieselPriceMapTab snapshot={snapshot} /> : null}
            </div>
        </div>
    );
}

function RefreshButton({ refreshing, onClick }: { refreshing: boolean; onClick: () => void }) {
    return (
        <button type="button" className="inline-flex h-[14px] w-[14px] items-center justify-center text-primary" aria-label="Refresh diesel prices" onClick={onClick}>
            {refreshing ? <TevuLoader centered={false} size="sm" label="Refreshing diesel prices" className="scale-75" /> : <img src="/assets/images/fuel/diesel-refresh.svg" alt="" width={14} height={14} className="h-[14px] w-[14px]" />}
        </button>
    );
}

