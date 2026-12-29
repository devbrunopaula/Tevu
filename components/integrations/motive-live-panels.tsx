import type { DriverHosClock, FaultAlert, StateMileageRow, TruckPosition } from '@/lib/integrations/motive/live';

function formatWhen(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function TruckPositionList({ positions, title = 'Truck positions' }: { positions: TruckPosition[]; title?: string }) {
    if (positions.length === 0) {
        return null;
    }
    return (
        <section className="panel mt-4" data-motive-truck-positions>
            <h2 className="text-[15px] font-bold text-[#0e1726] dark:text-white-light">{title}</h2>
            <ul className="mt-3 flex flex-col gap-2">
                {positions.map((row) => (
                    <li key={row.motiveVehicleId} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#eef1f6] pb-2 last:border-b-0 dark:border-[#253b5c]">
                        <div>
                            <p className="text-[13px] font-semibold text-[#0e1726] dark:text-white-light">{row.vehicleNumber ?? row.motiveVehicleId}</p>
                            <p className="text-[12px] text-[#888ea8]">
                                {row.description ?? `${row.lat.toFixed(3)}, ${row.lon.toFixed(3)}`}
                                {row.driverName ? ` · ${row.driverName}` : ''}
                            </p>
                        </div>
                        <p className="text-[12px] font-semibold text-[#515365] dark:text-white-dark">
                            {row.speedMph != null ? `${row.speedMph} mph` : 'Speed —'}
                            {row.heading != null ? ` · ${Math.round(row.heading)}°` : ''}
                            {` · ${formatWhen(row.locatedAt)}`}
                        </p>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function DriverHosCards({ clocks }: { clocks: DriverHosClock[] }) {
    if (clocks.length === 0) {
        return null;
    }
    return (
        <section className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-motive-driver-hos>
            {clocks.map((clock) => (
                <article key={clock.motiveDriverId} className="rounded-[14px] border border-[#e6eaf2] bg-white px-4 py-3 dark:border-[#253b5c] dark:bg-[#0e1726]">
                    <p className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">{clock.driverName ?? 'Driver'}</p>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#888ea8]">{clock.dutyStatus ?? 'HOS'}</p>
                    <p className="mt-1 text-[11px] text-[#888ea8]">Motive driver {clock.motiveDriverId}</p>
                    <p className="mt-2 text-[12px] text-[#515365] dark:text-white-dark">
                        Drive {clock.driveHours ?? '—'}h · Shift {clock.shiftHours ?? '—'}h · Cycle {clock.cycleHours ?? '—'}h
                    </p>
                </article>
            ))}
        </section>
    );
}

export function StateMileageTable({ rows }: { rows: StateMileageRow[] }) {
    if (rows.length === 0) {
        return (
            <div className="panel">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">Mileage Report</h2>
                <p className="mt-2 text-sm text-white-dark">State mileage for quarterly fuel tax reporting will appear here after Motive syncs IFTA trips.</p>
            </div>
        );
    }
    const totals = new Map<string, number>();
    for (const row of rows) {
        totals.set(row.jurisdiction, (totals.get(row.jurisdiction) ?? 0) + row.miles);
    }
    return (
        <div className="panel" data-ifta-state-mileage>
            <h2 className="text-lg font-semibold text-black dark:text-white-light">IFTA State Mileage</h2>
            <table className="mt-3 w-full text-left text-sm">
                <thead>
                    <tr className="text-[12px] font-semibold text-[#888ea8]">
                        <th className="py-2">State</th>
                        <th className="py-2">Miles</th>
                    </tr>
                </thead>
                <tbody>
                    {Array.from(totals.entries()).map(([state, miles]) => (
                        <tr key={state} className="border-t border-[#eef1f6] dark:border-[#253b5c]">
                            <td className="py-2 font-semibold">{state}</td>
                            <td className="py-2">{miles.toFixed(1)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export function FaultAlertList({ alerts }: { alerts: FaultAlert[] }) {
    if (alerts.length === 0) {
        return null;
    }
    return (
        <section className="panel mb-4" data-motive-fault-alerts>
            <h2 className="text-lg font-semibold text-[#0e1726] dark:text-white-light">Engine fault alerts</h2>
            <ul className="mt-3 flex flex-col gap-2">
                {alerts.map((alert) => (
                    <li key={alert.id} className="text-sm text-[#515365] dark:text-white-dark">
                        <span className="font-semibold text-[#0e1726] dark:text-white-light">{alert.codeLabel ?? 'Fault'}</span>
                        {alert.description ? ` · ${alert.description}` : ''}
                    </li>
                ))}
            </ul>
        </section>
    );
}
