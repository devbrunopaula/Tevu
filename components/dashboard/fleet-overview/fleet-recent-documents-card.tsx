'use client';

import FleetRecentDocuments from '@/components/dashboard/fleet-overview/fleet-recent-documents';
import type { FleetDocumentRow } from '@/lib/fleet-overview/metrics';

export default function FleetRecentDocumentsCard({ items }: { items: FleetDocumentRow[] }) {
    return (
        <div className="fleet-docs-card panel border border-[#e0e6ed] !p-5 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <h6 className="mb-4 text-[15px] font-bold text-black dark:text-white-light">Recent Documents</h6>
            <FleetRecentDocuments items={items} />
        </div>
    );
}