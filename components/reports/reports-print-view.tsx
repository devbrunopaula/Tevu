'use client';

import { TevuHorizontalLockup } from '@/components/brand/tevu-mark';
import IconDownload from '@/components/icon/icon-download';
import IconPrinter from '@/components/icon/icon-printer';
import { ExpenseDonutChart, RevenueYearChart } from '@/components/reports/reports-charts';
import { formatMiles, formatReportDay, formatReportDayYear, formatUsd, formatUsdExact } from '@/lib/reports/format';
import { REPORT_SHEET_LABELS, REPORT_TAB_LABELS, type ReportSnapshot } from '@/lib/reports/types';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useState } from 'react';

export function ReportsPrintView({ snapshot, logoUrl }: { snapshot: ReportSnapshot; logoUrl: string | null }) {
    const [paper, setPaper] = useState<'letter' | 'a4'>('letter');
    const query = typeof window === 'undefined' ? '' : window.location.search.replace(/^\?/, '');
    const eq = snapshot.filters.sheet === 'annual' ? snapshot.annual.equation : snapshot.weekly.equation;

    const downloadPdf = async () => {
        try {
            const params = new URLSearchParams(query);
            params.set('format', 'pdf');
            params.set('paper', paper);
            const response = await fetch(`/api/reports/export?${params.toString()}`);
            if (!response.ok) {
                throw new Error('PDF download failed.');
            }
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = `tevu-reports-${paper}.pdf`;
            anchor.click();
            URL.revokeObjectURL(url);
            toast.success('PDF report downloaded.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'PDF download failed.');
        }
    };

    const printNow = () => {
        try {
            window.print();
            toast.success('Print dialog opened.');
        } catch {
            toast.error('Print is not available.');
        }
    };

    return (
        <div className={`reports-print ${paper === 'a4' ? 'reports-print-a4' : 'reports-print-letter'}`} data-print-preview>
            <div className="print:hidden">
                <Link href={`/reports?${query}`} className="text-sm font-semibold text-primary">
                    ← Back to Reports
                </Link>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-[22px] font-bold text-[#001C56]">Print preview</h1>
                        <p className="text-xs text-white-dark">
                            Reports · {REPORT_TAB_LABELS[snapshot.filters.tab]} + {REPORT_SHEET_LABELS[snapshot.filters.sheet]} · {snapshot.filters.year} ·{' '}
                            {snapshot.filters.truck === 'all' ? 'All trucks' : snapshot.filters.truck}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <select className="form-select h-10 w-[110px]" value={paper} onChange={(event) => setPaper(event.target.value === 'a4' ? 'a4' : 'letter')}>
                            <option value="letter">Letter</option>
                            <option value="a4">A4</option>
                        </select>
                        <select className="form-select h-10 w-[120px]" defaultValue="portrait" aria-label="Orientation">
                            <option value="portrait">Portrait</option>
                        </select>
                        <button type="button" className="btn btn-outline-primary h-10 gap-1.5" onClick={() => void downloadPdf()}>
                            <IconDownload className="h-4 w-4" />
                            Download PDF
                        </button>
                        <button type="button" className="btn btn-primary h-10 gap-1.5" onClick={printNow}>
                            <IconPrinter className="h-4 w-4" />
                            Print
                        </button>
                    </div>
                </div>
            </div>

            <article className="reports-print-page mx-auto mt-4 bg-white p-8 shadow-lg print:mt-0 print:shadow-none">
                <header className="flex items-center justify-between border-b-2 border-[#001C56] pb-2">
                    {logoUrl ? (
                        // Signed company logo URL from storage; next/image is not used for short-lived signed URLs.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logoUrl} alt="" className="h-auto max-h-10 w-auto max-w-[100px] object-contain" />
                    ) : (
                        <TevuHorizontalLockup className="h-[40px] w-auto" />
                    )}
                    <div className="text-right">
                        <p className="text-sm font-bold text-[#001C56]">{snapshot.companyName}</p>
                        <p className="text-xs text-white-dark">Performance Report · {snapshot.range.label}</p>
                        <p className="text-xs text-white-dark">
                            {snapshot.filters.truck === 'all' ? 'All trucks' : snapshot.filters.truck} · {snapshot.filters.driver === 'all' ? 'All drivers' : snapshot.filters.driver} · Generated{' '}
                            {formatReportDayYear(new Date().toISOString().slice(0, 10))}
                        </p>
                    </div>
                </header>
                <h2 className="mt-4 text-lg font-bold text-[#001C56]">{REPORT_TAB_LABELS[snapshot.filters.tab]}</h2>
                <div className="mt-3 grid grid-cols-5 gap-2">
                    {[
                        ['Gross revenue', formatUsd(snapshot.kpis.grossRevenue.current)],
                        ['Settled amount', formatUsd(snapshot.kpis.settledAmount.current)],
                        ['Loads', String(snapshot.kpis.loads.current)],
                        ['Billed miles', formatMiles(snapshot.kpis.billedMiles.current)],
                        ['Net profit', formatUsd(snapshot.kpis.netProfit.current)],
                    ].map(([label, value]) => (
                        <div key={label} className="rounded border border-[#e0e6ed] p-2">
                            <p className="text-[10px] text-white-dark">{label}</p>
                            <p className="text-sm font-bold text-[#001C56]">{value}</p>
                        </div>
                    ))}
                </div>
                <div className="mt-4 grid grid-cols-[1.6fr_1fr] gap-3">
                    <div className="rounded border border-[#e0e6ed] p-3">
                        <p className="text-sm font-bold">Revenue vs previous year</p>
                        <RevenueYearChart points={snapshot.revenueByMonth} year={snapshot.filters.year} />
                    </div>
                    <div className="rounded border border-[#e0e6ed] p-3">
                        <p className="text-sm font-bold">Expenses by category</p>
                        <ExpenseDonutChart slices={snapshot.expenses} totalCents={snapshot.expenseTotalCents} />
                        <ul className="mt-2 space-y-1">
                            {snapshot.expenses.map((slice) => (
                                <li key={slice.id} className="flex justify-between text-xs">
                                    <span>{slice.label}</span>
                                    <span className="font-semibold">{slice.percent}%</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
                <p className="mt-4 text-sm font-bold">
                    {REPORT_SHEET_LABELS[snapshot.filters.sheet]} · {formatReportDay(snapshot.weekly.weekStartIso)} – {formatReportDayYear(snapshot.weekly.weekEndIso)}
                </p>
                <div className="mt-2 flex items-stretch gap-2">
                    <div className="min-w-0 flex-1 rounded bg-[#f8fafc] p-2">
                        <p className="text-[10px]">Gross revenue</p>
                        <p className="font-bold">{formatUsdExact(eq.grossCents)}</p>
                    </div>
                    <span className="self-center font-bold text-white-dark">+</span>
                    <div className="min-w-0 flex-1 rounded bg-[#f8fafc] p-2">
                        <p className="text-[10px]">Refunds</p>
                        <p className="font-bold text-[#00ab55]">{formatUsdExact(eq.refundsCents)}</p>
                    </div>
                    <span className="self-center font-bold text-white-dark">−</span>
                    <div className="min-w-0 flex-1 rounded bg-[#f8fafc] p-2">
                        <p className="text-[10px]">Deductions & charges</p>
                        <p className="font-bold text-[#e7515a]">{formatUsdExact(eq.deductionsCents)}</p>
                    </div>
                    <span className="self-center font-bold text-white-dark">=</span>
                    <div className="min-w-0 flex-1 rounded bg-[#001C56] p-2 text-white">
                        <p className="text-[10px]">Settled amount</p>
                        <p className="font-bold">{formatUsdExact(eq.settledCents)}</p>
                    </div>
                </div>
                {snapshot.filters.sheet === 'annual' ? (
                    <table className="mt-3 w-full text-xs">
                        <thead>
                            <tr className="bg-[#f6f8fa] text-left text-white-dark">
                                <th className="px-2 py-1">Freight bill</th>
                                <th>Date</th>
                                <th>Origin → Destination</th>
                                <th>Gross</th>
                                <th>Truck</th>
                            </tr>
                        </thead>
                        <tbody>
                            {snapshot.annual.bills.map((row) => (
                                <tr key={row.id} className="border-t border-[#e0e6ed]">
                                    <td className="px-2 py-1">{row.freightBill}</td>
                                    <td>{formatReportDay(row.date)}</td>
                                    <td className="whitespace-nowrap">{row.lane}</td>
                                    <td>{formatUsdExact(row.grossCents)}</td>
                                    <td>{row.truck}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : snapshot.filters.sheet === 'expenses' ? (
                    <table className="mt-3 w-full text-xs">
                        <thead>
                            <tr className="bg-[#f6f8fa] text-left text-white-dark">
                                <th className="px-2 py-1">Date</th>
                                <th>Category</th>
                                <th>Description</th>
                                <th>Truck</th>
                                <th>Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {snapshot.expensesSheet.map((row) => (
                                <tr key={row.id} className="border-t border-[#e0e6ed]">
                                    <td className="px-2 py-1">{formatReportDay(row.date)}</td>
                                    <td>{row.category}</td>
                                    <td>{row.description}</td>
                                    <td>{row.truck}</td>
                                    <td>{formatUsdExact(row.amountCents)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <table className="mt-3 w-full text-xs">
                        <thead>
                            <tr className="bg-[#f6f8fa] text-left text-white-dark">
                                <th className="px-2 py-1">Freight bill</th>
                                <th>Pickup</th>
                                <th>Origin</th>
                                <th>Destination</th>
                                <th>Miles</th>
                                <th>Gross</th>
                                <th>Truck</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(snapshot.filters.sheet === 'loads' ? snapshot.loadsDetail : snapshot.weekly.freight).map((row) => (
                                <tr key={row.id} className="border-t border-[#e0e6ed]">
                                    <td className="px-2 py-1">{'freightBill' in row ? row.freightBill : row.loadNumber}</td>
                                    <td>{formatReportDay('pickupDate' in row ? row.pickupDate : row.date)}</td>
                                    <td className="whitespace-nowrap">{row.origin}</td>
                                    <td className="whitespace-nowrap">{row.destination}</td>
                                    <td>{formatMiles(row.miles)}</td>
                                    <td>{formatUsdExact('grossCents' in row ? row.grossCents : row.revenueCents)}</td>
                                    <td>{row.truck}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                {snapshot.filters.sheet === 'weekly' ? (
                    <table className="mt-4 w-full text-xs">
                        <thead>
                            <tr className="bg-[#f6f8fa] text-left text-white-dark">
                                <th className="px-2 py-1">Deduction</th>
                                <th>Category</th>
                                <th>Date</th>
                                <th>Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {snapshot.weekly.deductions.map((row) => (
                                <tr key={row.id} className="border-t border-[#e0e6ed]">
                                    <td className="px-2 py-1">{row.deduction}</td>
                                    <td>{row.category}</td>
                                    <td>{formatReportDay(row.date)}</td>
                                    <td>{formatUsdExact(row.amountCents)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : null}
                <footer className="mt-8 flex justify-between text-[10px] text-white-dark">
                    <span>Generated by Tevu • Manage every mile • page 1 of 1</span>
                    <span>{snapshot.companyName}</span>
                </footer>
            </article>
        </div>
    );
}
