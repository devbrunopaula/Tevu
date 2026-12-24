'use client';

import IconClipboardText from '@/components/icon/icon-clipboard-text';
import IconNotes from '@/components/icon/icon-notes';
import IconWheel from '@/components/icon/icon-wheel';
import type { FleetComplianceMaintenanceRow, FleetComplianceMaintenanceTone } from '@/lib/fleet-overview/compliance-maintenance';
import Link from 'next/link';

const BADGE_CLASS: Record<FleetComplianceMaintenanceTone, string> = {
    success: 'fleet-compliance-badge fleet-compliance-badge-success',
    warning: 'fleet-compliance-badge fleet-compliance-badge-warning',
    danger: 'fleet-compliance-badge fleet-compliance-badge-danger',
    neutral: 'fleet-compliance-badge fleet-compliance-badge-neutral',
};

function RowIcon({ id }: { id: string }) {
    if (id.startsWith('pm')) {
        return <IconWheel className="h-[18px] w-[18px]" />;
    }
    if (id.startsWith('dot')) {
        return <IconClipboardText className="h-[18px] w-[18px]" />;
    }
    return <IconNotes className="h-[18px] w-[18px]" />;
}

export default function FleetComplianceMaintenance({ rows }: { rows: FleetComplianceMaintenanceRow[] }) {
    return (
        <div className="fleet-compliance-card panel border border-[#e0e6ed] !p-5 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="mb-4 flex items-center justify-between gap-2">
                <h6 className="text-[15px] font-bold text-black dark:text-white-light">Compliance &amp; Maintenance</h6>
                <Link href="/maintenance" className="fleet-card-view-all">
                    View All
                </Link>
            </div>
            <ul className="fleet-compliance-list">
                {rows.map((row, index) => (
                    <li key={row.id} className={index < rows.length - 1 ? 'fleet-compliance-row-divider' : ''}>
                        <Link href={row.href} className="fleet-compliance-row">
                            <span className="fleet-compliance-icon">
                                <RowIcon id={row.id} />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-[13px] font-bold text-black dark:text-white-light">{row.title}</span>
                                <span className="block truncate text-xs text-[#888ea8]">{row.subtitle}</span>
                            </span>
                            <span className={BADGE_CLASS[row.badgeTone]}>{row.badgeLabel}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
}