'use client';

import IconTrashLines from '@/components/icon/icon-trash-lines';
import DispatchKpiCards from '@/components/loads/dispatch-kpi-cards';
import { LoadRouteNowrap } from '@/components/loads/load-route-text';
import { LoadStatusBadge, LoadStatusBar } from '@/components/loads/load-workflow';
import { LoadsPageActions } from '@/components/loads/loads-page-actions';
import { LOADS_PAGE_TITLE } from '@/components/loads/loads-tab-header';
import { LoadsResizablePreviewTable } from '@/components/loads/loads-resizable-preview-table';
import { LoadsToolbar } from '@/components/loads/loads-toolbar';
import { useLoadsDispatchTablePreferences } from '@/hooks/use-loads-dispatch-table-preferences';
import { DEFAULT_WEEK_DEFINITION } from '@/lib/account/week-definition';
import { DEFAULT_LOADS_APPLIED_FILTERS } from '@/lib/loads/filters';
import { agentLabel, driverLabel } from '@/lib/loads/dispatch';
import { roundRpm } from '@/lib/ratecon-parser';
import type { DispatchLoad } from '@/lib/loads/dispatch';
import { LOADS_VISUAL_FIXTURE_LOADS, LOADS_VISUAL_FIXTURE_TENANT_ID, LOADS_VISUAL_FIXTURE_USER_ID } from '@/lib/loads/visual-fixture-loads';
import type { LayoutWidthBucket } from '@/lib/table/column-width-persistence';
import { useState } from 'react';

/** Playwright / SSR fixture: real toolbar + table cells (same nowrap route rules as DispatchBoard). */
export function LoadsVisualDispatchPreview({
    loads = LOADS_VISUAL_FIXTURE_LOADS,
    ssrLayoutBucket,
    ssrTableContainerWidth,
}: {
    loads?: DispatchLoad[];
    ssrLayoutBucket?: LayoutWidthBucket;
    ssrTableContainerWidth?: number;
}) {
    const [query, setQuery] = useState('');
    const [filters, setFilters] = useState(DEFAULT_LOADS_APPLIED_FILTERS);
    const tablePrefs = useLoadsDispatchTablePreferences({
        userId: LOADS_VISUAL_FIXTURE_USER_ID,
        tenantId: LOADS_VISUAL_FIXTURE_TENANT_ID,
        role: 'tenant_owner',
        syncToProfile: false,
        ssrLayoutBucket,
    });

    const previewNow = new Date('2026-12-21T12:00:00');
    return (
        <div>
            <div className="mb-6 flex min-w-0 flex-col gap-3 lg:mb-8 lg:flex-row lg:items-center lg:justify-between">
                <h1 className={LOADS_PAGE_TITLE}>Loads</h1>
                <LoadsPageActions />
            </div>
            <DispatchKpiCards loads={loads} weekDefinition={DEFAULT_WEEK_DEFINITION} now={previewNow} />
            <div className="panel min-w-0 max-w-full !p-3 md:!p-4 xl:!p-5">
                <LoadsToolbar
                    query={query}
                    onQueryChange={setQuery}
                    filters={filters}
                    onFiltersChange={setFilters}
                    draftCount={1}
                    role="tenant_owner"
                    columnVisibility={tablePrefs.visibility}
                    onColumnVisibilityChange={tablePrefs.setColumnVisible}
                    onResetTableColumns={tablePrefs.resetTableColumns}
                    deleteAction={
                        <button type="button" className="inline-flex h-10 w-10 items-center justify-center text-[#e7515a]" aria-label="Delete selected loads" data-loads-toolbar-action="delete-selected">
                            <IconTrashLines className="h-4 w-4" />
                        </button>
                    }
                />
                <section aria-label="Loads table preview" className="loads-dispatch-datatable datatables hidden min-w-0 w-full overflow-x-auto md:block">
                    <LoadsResizablePreviewTable loads={loads} tablePrefs={tablePrefs} ssrTableContainerWidth={ssrTableContainerWidth} />
                </section>
                <section className="space-y-3 md:hidden" aria-label="Loads mobile cards preview">
                    {loads.map((load) => (
                        <article key={load.id} className="relative rounded-md border border-[#e0e6ed] p-3 ps-4 dark:border-[#17263c]">
                            <span className="absolute left-2 top-4">
                                <LoadStatusBar status={load.status} />
                            </span>
                            <div className="flex items-start gap-2">
                                <input type="checkbox" className="form-checkbox mt-1 h-4 w-4" readOnly aria-label={`Select ${load.loadNumber}`} />
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="font-bold text-[#0e1726] dark:text-white-light">{load.loadNumber}</p>
                                        <LoadStatusBadge status={load.status} />
                                    </div>
                                    <p className="mt-2 text-sm font-semibold text-[#0e1726] dark:text-white-light">
                                        <LoadRouteNowrap
                                            originCity={load.originCity}
                                            originState={load.originState}
                                            destinationCity={load.destinationCity}
                                            destinationState={load.destinationState}
                                        />
                                    </p>
                                    <p className="mt-1 text-xs text-[#888ea8]">
                                        Agent {agentLabel(load.agentCode)} · {driverLabel(load.driverName)}
                                    </p>
                                    <div className="mt-1 flex items-center justify-between">
                                        <span className="text-xs font-semibold text-primary">
                                            RPM {load.rpm == null ? '—' : `$${roundRpm(load.rpm).toFixed(2)}`}
                                        </span>
                                        <IconTrashLines className="h-4 w-4 text-[#e7515a]" />
                                    </div>
                                </div>
                            </div>
                        </article>
                    ))}
                </section>
            </div>
        </div>
    );
}