'use client';

import Link from 'next/link';
import type { FleetComplianceAlert, FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { formatExpiresInDays } from '@/lib/fleet-overview/metrics';
import { FleetIconTile, FleetOutlineLink, FleetTruckIcon } from './fleet-shared';

function OpenLink() {
    return (
        <Link
            href="/maintenance"
            className="grid h-7 w-7 shrink-0 place-content-center rounded-md border border-[#E0E6ED] text-[#506690] hover:border-primary hover:text-primary dark:border-[#1b2e4b]"
            aria-label="Open maintenance"
        >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden>
                <path d="M8 16L16 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <path d="M10 8H16V14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        </Link>
    );
}

function ComplianceCard({ alert }: { alert: FleetComplianceAlert }) {
    const danger = alert.tone === 'danger';
    const accent = danger ? '#E7515A' : '#E2A03F';
    const pill = danger ? 'bg-[#FDECEE] text-[#E7515A]' : 'bg-[#FFF6E8] text-[#E2A03F]';
    return (
        <div className="panel flex h-full min-h-[112px] flex-col justify-center !rounded-2xl border-l-[3px] !p-4" style={{ borderLeftColor: accent }}>
            <div className="flex items-start gap-3">
                {alert.kind === 'dot_medical' && alert.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={alert.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                ) : alert.kind === 'dot_medical' ? (
                    <FleetIconTile tone="warning" className="h-10 w-10">
                        <span className="text-[11px] font-bold">DR</span>
                    </FleetIconTile>
                ) : (
                    <FleetIconTile tone="danger" className="h-10 w-10">
                        <FleetTruckIcon className="h-5 w-5" />
                    </FleetIconTile>
                )}
                <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                        <h6 className="text-sm font-bold text-black dark:text-white-light">{alert.title}</h6>
                        <OpenLink />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${pill}`}>{formatExpiresInDays(alert.expiresInDays)}</span>
                        <span className="rounded-md bg-[#F4F6FB] px-2 py-0.5 text-[11px] font-semibold text-[#506690] dark:bg-[#1B2338] dark:text-white-dark">{alert.subjectLabel}</span>
                    </div>
                    <p className="mt-1.5 whitespace-nowrap text-[11px] leading-4 text-[#888ea8]">{alert.dueLabel}</p>
                </div>
            </div>
        </div>
    );
}

export default function FleetComplianceAlerts({ metrics }: { metrics: FleetOverviewMetrics }) {
    if (metrics.complianceAlerts.length === 0) {
        return (
            <div className="panel flex h-full min-h-[240px] flex-col items-center justify-center !rounded-2xl !p-5 text-center">
                <p className="text-sm font-semibold text-black dark:text-white-light">No compliance alerts</p>
                <p className="mt-1 max-w-xs text-xs text-white-dark">Medical cards and inspection dates will surface here when they are on file.</p>
                <div className="mt-4">
                    <FleetOutlineLink href="/maintenance">Maintenance &amp; Compliance</FleetOutlineLink>
                </div>
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col gap-4">
            {metrics.complianceAlerts.map((alert) => (
                <div key={alert.id} className="min-h-[112px] flex-1">
                    <ComplianceCard alert={alert} />
                </div>
            ))}
        </div>
    );
}
