'use client';

import { LoadRouteNowrap } from '@/components/loads/load-route-text';
import { LoadsResizablePreviewTable } from '@/components/loads/loads-resizable-preview-table';
import { LoadsToolbar } from '@/components/loads/loads-toolbar';
import { useLoadsDispatchTablePreferences } from '@/hooks/use-loads-dispatch-table-preferences';
import { DEFAULT_LOADS_APPLIED_FILTERS } from '@/lib/loads/filters';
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

    return (
        <div>
            <div className="panel min-w-0 max-w-full !p-3 sm:!p-5">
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
                />
                <section aria-label="Loads table preview" className="loads-dispatch-datatable datatables hidden min-w-0 w-full overflow-x-auto md:block">
                    <LoadsResizablePreviewTable loads={loads} tablePrefs={tablePrefs} ssrTableContainerWidth={ssrTableContainerWidth} />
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