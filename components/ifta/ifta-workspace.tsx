import Link from 'next/link';
import { MotiveSyncBadge, MotiveSyncNote } from '@/components/integrations/motive-sync-badge';
import type { IftaQuarterReport } from '@/lib/ifta/reports';

const LINKS = [
    { href: '/ifta', label: 'IFTA Report' },
    { href: '/ifta/state-mileage', label: 'State Mileage Report' },
    { href: '/ifta/eld-imports', label: 'ELD Imports' },
    { href: '/ifta/filing', label: 'Quarterly Filing' },
] as const;

export function IftaWorkspace({
    title,
    report,
    view,
    iftaLocked,
}: {
    title: string;
    report: IftaQuarterReport;
    view: 'report' | 'state' | 'eld' | 'filing';
    iftaLocked: boolean;
}) {
    return (
        <div data-ifta-workspace={view}>
            <div className="tevu-page-header">
                <Link href="/fuel" className="tevu-page-back">
                    ← Back to Fuel
                </Link>
                <div>
                    <h1 className="tevu-page-title">{title}</h1>
                    <p className="mt-1 text-sm text-white-dark">
                        {report.quarter.key} · {report.quarter.start} to {report.quarter.end}
                    </p>
                    <MotiveSyncNote locked={iftaLocked} />
                </div>
            </div>
            <div className="mt-[10px] flex flex-wrap gap-2">
                {LINKS.map((link) => (
                    <Link key={link.href} href={link.href} className="btn btn-outline-primary btn-sm">
                        {link.label}
                    </Link>
                ))}
            </div>
            {view === 'report' ? <ReportPanel report={report} /> : null}
            {view === 'state' ? <StatePanel report={report} locked={iftaLocked} /> : null}
            {view === 'eld' ? <EldPanel report={report} locked={iftaLocked} /> : null}
            {view === 'filing' ? <FilingPanel report={report} /> : null}
        </div>
    );
}

function ReportPanel({ report }: { report: IftaQuarterReport }) {
    return (
        <div className="panel mt-4">
            <h2 className="text-lg font-semibold text-black dark:text-white-light">IFTA Report</h2>
            {report.trips.length === 0 ? (
                <p className="mt-2 text-sm text-white-dark">No trips for this quarter yet.</p>
            ) : (
                <table className="mt-3 w-full text-left text-sm">
                    <thead>
                        <tr className="text-[12px] font-semibold text-[#888ea8]">
                            <th className="py-2">Date</th>
                            <th className="py-2">Truck</th>
                            <th className="py-2">State</th>
                            <th className="py-2">Miles</th>
                            <th className="py-2">Source</th>
                        </tr>
                    </thead>
                    <tbody>
                        {report.trips.map((trip) => (
                            <tr key={trip.id} className="border-t border-[#eef1f6] dark:border-[#253b5c]">
                                <td className="py-2">{trip.logDate}</td>
                                <td className="py-2">{trip.unitNumber ?? '—'}</td>
                                <td className="py-2">{trip.jurisdiction ?? '—'}</td>
                                <td className="py-2">{trip.miles.toFixed(1)}</td>
                                <td className="py-2">
                                    <MotiveSyncBadge source={trip.source} />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            <h3 className="mt-6 text-base font-semibold">Miles by truck</h3>
            <ul className="mt-2 space-y-1 text-sm">
                {report.milesByTruck.map((row) => (
                    <li key={row.unitNumber}>
                        {row.unitNumber}: {row.miles.toFixed(1)} mi
                    </li>
                ))}
            </ul>
        </div>
    );
}

function StatePanel({ report, locked }: { report: IftaQuarterReport; locked: boolean }) {
    return (
        <div className="panel mt-4" data-ifta-state-mileage>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">State Mileage Report</h2>
                {locked ? null : (
                    <button type="button" className="btn btn-primary btn-sm" disabled>
                        Add state miles
                    </button>
                )}
            </div>
            <MotiveSyncNote locked={locked} />
            <table className="mt-3 w-full text-left text-sm">
                <thead>
                    <tr className="text-[12px] font-semibold text-[#888ea8]">
                        <th className="py-2">State</th>
                        <th className="py-2">Miles</th>
                        <th className="py-2">Source</th>
                    </tr>
                </thead>
                <tbody>
                    {report.milesByState.map((row) => (
                        <tr key={row.jurisdiction} className="border-t border-[#eef1f6] dark:border-[#253b5c]">
                            <td className="py-2 font-semibold">{row.jurisdiction}</td>
                            <td className="py-2">{row.miles.toFixed(1)}</td>
                            <td className="py-2">
                                <MotiveSyncBadge source={row.source} />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <h3 className="mt-6 text-base font-semibold">Fuel by state</h3>
            <ul className="mt-2 space-y-1 text-sm">
                {report.fuelByState.map((row) => (
                    <li key={row.jurisdiction}>
                        {row.jurisdiction}: {row.gallons.toFixed(1)} gal
                    </li>
                ))}
            </ul>
        </div>
    );
}

function EldPanel({ report, locked }: { report: IftaQuarterReport; locked: boolean }) {
    return (
        <div className="panel mt-4" data-ifta-eld-imports>
            <h2 className="text-lg font-semibold text-black dark:text-white-light">ELD Imports</h2>
            {locked ? (
                <button type="button" className="btn btn-outline-primary btn-sm mt-3" disabled>
                    Import ELD file
                </button>
            ) : (
                <Link href="/ifta/map-helper" className="btn btn-outline-primary btn-sm mt-3 inline-flex">
                    Import ELD file
                </Link>
            )}
            <MotiveSyncNote locked={locked} />
            <ul className="mt-4 space-y-2 text-sm">
                {report.trips.map((trip) => (
                    <li key={trip.id} className="flex flex-wrap items-center gap-2">
                        <span>
                            {trip.logDate} · {trip.unitNumber ?? 'Truck'} · {trip.jurisdiction ?? '—'} · {trip.miles.toFixed(1)} mi
                        </span>
                        <MotiveSyncBadge source={trip.source} />
                    </li>
                ))}
            </ul>
        </div>
    );
}

function FilingPanel({ report }: { report: IftaQuarterReport }) {
    return (
        <div className="panel mt-4" data-ifta-filing>
            <h2 className="text-lg font-semibold text-black dark:text-white-light">Quarterly Filing</h2>
            <p className="mt-1 text-sm text-white-dark">Tax uses fleet miles per gallon and purchased gallons by state.</p>
            <table className="mt-3 w-full text-left text-sm">
                <thead>
                    <tr className="text-[12px] font-semibold text-[#888ea8]">
                        <th className="py-2">State</th>
                        <th className="py-2">Miles</th>
                        <th className="py-2">Gallons</th>
                        <th className="py-2">Tax due</th>
                    </tr>
                </thead>
                <tbody>
                    {report.filing.map((row) => (
                        <tr key={row.jurisdiction} className="border-t border-[#eef1f6] dark:border-[#253b5c]">
                            <td className="py-2 font-semibold">{row.jurisdiction}</td>
                            <td className="py-2">{row.miles.toFixed(1)}</td>
                            <td className="py-2">{row.gallons.toFixed(1)}</td>
                            <td className="py-2">{row.taxDue == null ? '—' : `$${row.taxDue.toFixed(2)}`}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
