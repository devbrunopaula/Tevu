'use client';

import { LoadRouteNowrap } from '@/components/loads/load-route-text';
import { LoadsPlaceLine } from '@/components/loads/loads-place-line';
import { LoadsToolbar } from '@/components/loads/loads-toolbar';
import { DEFAULT_LOADS_APPLIED_FILTERS } from '@/lib/loads/filters';
import { LOAD_STATUS_LABELS, agentLabel, driverLabel, type DispatchLoad } from '@/lib/loads/dispatch';
import { formatRpm } from '@/lib/ratecon-parser';
import { LOADS_VISUAL_FIXTURE_LOADS } from '@/lib/loads/visual-fixture-loads';
import { useState } from 'react';

/** Playwright / SSR fixture: real toolbar + table cells (same nowrap route rules as DispatchBoard). */
export function LoadsVisualDispatchPreview({ loads = LOADS_VISUAL_FIXTURE_LOADS }: { loads?: DispatchLoad[] }) {
    const [query, setQuery] = useState('');
    const [filters, setFilters] = useState(DEFAULT_LOADS_APPLIED_FILTERS);

    return (
        <div>
            <div className="panel min-w-0 max-w-full overflow-x-hidden">
                <LoadsToolbar query={query} onQueryChange={setQuery} filters={filters} onFiltersChange={setFilters} draftCount={1} />
                <section aria-label="Loads table preview" className="datatables hidden min-w-0 overflow-x-auto md:block">
                    <table className="mantine-datatable-table w-full min-w-[42rem] border-collapse text-sm">
                        <thead className="mantine-datatable-header">
                            <tr>
                                {['Load #', 'Status', 'Agent', 'Driver', 'Pickup', 'Delivery', 'RPM'].map((title) => (
                                    <th key={title} className="!border-white-light/40 !bg-[#f6f8fa] !px-3 !py-3 !text-xs !font-semibold dark:!border-[#191e3a] dark:!bg-[#1a2941]">
                                        {title}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {loads.map((load) => (
                                <tr key={load.id} className="mantine-datatable-row border-b border-white-light/40 dark:border-[#191e3a]">
                                    <td className="!px-3 !py-3">
                                        <span className="whitespace-nowrap font-mono font-bold text-black dark:text-white-light">{load.loadNumber ?? '—'}</span>
                                    </td>
                                    <td className="!px-3 !py-3">
                                        <span className="whitespace-nowrap text-sm font-semibold">{LOAD_STATUS_LABELS[load.status as keyof typeof LOAD_STATUS_LABELS] ?? load.status}</span>
                                    </td>
                                    <td className="!px-3 !py-3">
                                        <span className="whitespace-nowrap font-semibold text-black dark:text-white-light">{agentLabel(load.agentCode)}</span>
                                    </td>
                                    <td className="!px-3 !py-3">
                                        <span className="whitespace-nowrap font-semibold text-black dark:text-white-light">{driverLabel(load.driverName)}</span>
                                    </td>
                                    <td className="!px-3 !py-3">
                                        <LoadsPlaceLine city={load.originCity} state={load.originState} date={load.pickupDate} timestamp={load.pickupAt} />
                                    </td>
                                    <td className="!px-3 !py-3">
                                        <LoadsPlaceLine city={load.destinationCity} state={load.destinationState} date={load.deliveryDate} timestamp={load.deliveryAt} />
                                    </td>
                                    <td className="!px-3 !py-3 text-end">
                                        <span className="whitespace-nowrap tabular-nums">{formatRpm(load.rpm)}</span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>
                <section className="space-y-3 md:hidden" aria-label="Loads mobile cards preview">
                    {loads.map((load) => (
                        <article key={load.id} className="rounded-md border border-white-light p-4 dark:border-[#17263c]">
                            <p className="font-mono text-lg font-bold">{load.loadNumber}</p>
                            <p className="mt-1 text-sm text-white-dark">
                                <LoadRouteNowrap
                                    originCity={load.originCity}
                                    originState={load.originState}
                                    destinationCity={load.destinationCity}
                                    destinationState={load.destinationState}
                                />
                            </p>
                        </article>
                    ))}
                </section>
            </div>
        </div>
    );
}