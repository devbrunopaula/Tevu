'use client';

import IconArrowForward from '@/components/icon/icon-arrow-forward';
import IconWheel from '@/components/icon/icon-wheel';
import Link from 'next/link';
import type { FleetComplianceAlert, FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { formatExpiresInDays } from '@/lib/fleet-overview/metrics';
import { FleetIconTile } from './fleet-shared';

function ComplianceCard({ alert, avatarUrl }: { alert: FleetComplianceAlert; avatarUrl?: string | null }) {
    const borderTone = alert.tone === 'danger' ? 'border-danger/40' : 'border-warning/40';
    const badgeTone = alert.tone === 'danger' ? 'bg-danger/10 text-danger' : 'bg-warning/10 text-warning';
    return (
        <ComplianceCardShell className={borderTone}>
            <div className="flex items-start gap-3">
                {alert.kind === 'dot_medical' && avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatarUrl} alt="" className="h-11 w-11 rounded-full object-cover" />
                ) : alert.kind === 'dot_medical' ? (
                    <FleetIconTile tone="warning">
                        <span className="text-xs font-bold">DR</span>
                    </FleetIconTile>
                ) : (
                    <FleetIconTile tone="danger">
                        <IconWheel className="h-5 w-5" />
                    </FleetIconTile>
                )}
                <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                        <h6 className="text-sm font-bold text-black dark:text-white-light">{alert.title}</h6>
                        <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${badgeTone}`}>{formatExpiresInDays(alert.expiresInDays)}</span>
                    </div>
                    <p className="text-sm font-semibold text-black dark:text-white-light">{alert.subjectLabel}</p>
                    <p className="mt-0.5 text-xs text-white-dark">{alert.dueLabel}</p>
                </div>
                <Link href="/maintenance" className="grid h-8 w-8 shrink-0 place-content-center rounded-md bg-primary/10 text-primary hover:bg-primary hover:text-white">
                    <IconArrowForward className="h-4 w-4" />
                </Link>
            </div>
        </ComplianceCardShell>
    );
}

function ComplianceCardShell({ className, children }: { className: string; children: React.ReactNode }) {
    return (
        <div className={`panel border-l-4 !p-4 ${className}`}>
            {children}
        </div>
    );
}

export default function FleetComplianceAlerts({ metrics }: { metrics: FleetOverviewMetrics }) {
    if (metrics.complianceAlerts.length === 0) {
        return (
            <div className="panel flex h-full flex-col justify-center !p-5 text-center">
                <p className="text-sm font-semibold text-black dark:text-white-light">No compliance alerts</p>
                <p className="mt-1 text-xs text-white-dark">Medical cards and inspection dates will surface here when they are on file.</p>
                <Link href="/maintenance" className="btn btn-outline-primary btn-sm mx-auto mt-4">
                    Maintenance &amp; Compliance
                </Link>
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col gap-4">
            {metrics.complianceAlerts.map((alert) => (
                <ComplianceCard key={alert.id} alert={alert} avatarUrl={alert.avatarUrl} />
            ))}
        </div>
    );
}