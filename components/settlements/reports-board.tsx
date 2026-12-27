'use client';

import { formatCents } from '@/lib/ratecon-parser';
import { yearEndToCsv } from '@/lib/settlements/calc';
import { DRIVER_TYPE_LABELS, type YearEndDriverRow } from '@/lib/settlements/types';
import { useMemo, useState } from 'react';

export function ReportsBoard({ rowsByYear }: { rowsByYear: Record<string, YearEndDriverRow[]> }) {
    const years = Object.keys(rowsByYear).sort((left, right) => right.localeCompare(left));
    const [year, setYear] = useState(years[0] ?? String(new Date().getFullYear()));
    const rows = useMemo(() => rowsByYear[year] ?? [], [rowsByYear, year]);
    const kpis = useMemo(() => {
        return {
            gross: rows.reduce((sum, row) => sum + row.grossPaidCents, 0),
            deductions: rows.reduce((sum, row) => sum + row.deductionsCents, 0),
            net: rows.reduce((sum, row) => sum + row.netPaidCents, 0),
            nec: rows.filter((row) => row.necEligible).length,
        };
    }, [rows]);

    function exportCsv() {
        const csv = yearEndToCsv(rows);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `settlements-${year}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    }

    return (
        <div className="settlements-stack">
            <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <h1 className="tevu-page-title">Year-End Reports</h1>
                <div className="settlements-toolbar">
                    <select className="form-select" value={year} onChange={(event) => setYear(event.target.value)}>
                        {(years.length > 0 ? years : [year]).map((value) => (
                            <option key={value} value={value}>
                                {value}
                            </option>
                        ))}
                    </select>
                    <button type="button" className="btn btn-outline-primary" onClick={exportCsv}>
                        CSV export
                    </button>
                </div>
            </div>
            <div className="settlements-kpi-grid">
                <Kpi label="YTD Gross Paid" value={formatCents(kpis.gross)} />
                <Kpi label="YTD Deductions" value={formatCents(kpis.deductions)} />
                <Kpi label="YTD Net Paid" value={formatCents(kpis.net)} />
                <Kpi label="1099-NEC Eligible Contractors" value={String(kpis.nec)} />
            </div>
            <div className="panel settlements-table-panel">
                <div className="settlements-table-wrap">
                    <table className="settlements-table">
                        <thead>
                            <tr>
                                <th>Driver</th>
                                <th>Driver Type</th>
                                <th>YTD Gross</th>
                                <th>YTD Deductions</th>
                                <th>YTD Net</th>
                                <th>Statements</th>
                                <th>1099-NEC</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="text-white-dark">
                                        No paid statements for {year}.
                                    </td>
                                </tr>
                            ) : (
                                rows.map((row) => (
                                    <tr key={`${row.driverUserId ?? row.driverName}`}>
                                        <td className="font-semibold">{row.driverName}</td>
                                        <td>{DRIVER_TYPE_LABELS[row.driverType]}</td>
                                        <td className="tabular-nums">{formatCents(row.grossPaidCents)}</td>
                                        <td className="tabular-nums">{formatCents(row.deductionsCents)}</td>
                                        <td className="tabular-nums">{formatCents(row.netPaidCents)}</td>
                                        <td>{row.statementCount}</td>
                                        <td>{row.necEligible ? 'Yes' : 'No'}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

function Kpi({ label, value }: { label: string; value: string }) {
    return (
        <div className="panel settlements-kpi-card">
            <p className="text-xs font-semibold uppercase tracking-wide text-white-dark">{label}</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-black dark:text-white-light">{value}</p>
        </div>
    );
}
