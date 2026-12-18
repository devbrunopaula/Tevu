import ViewPdfButton from '@/components/loads/view-pdf-button';
import type { LoadListItem } from '@/lib/loads/queries';
import { formatCents, formatIsoDate, formatRpm } from '@/lib/ratecon-parser';
import Link from 'next/link';

const STATUS_LABELS: Record<string, string> = {
    booked: 'Booked',
    picked_up: 'Picked up',
    in_route: 'In route',
    delivered: 'Delivered',
    settled: 'Settled',
};

function lane(load: LoadListItem): string {
    const origin = [load.originCity, load.originState].filter(Boolean).join(', ');
    const destination = [load.destinationCity, load.destinationState].filter(Boolean).join(', ');
    if (!origin && !destination) {
        return 'Lane not set';
    }
    return `${origin || '—'} → ${destination || '—'}`;
}

const LoadList = ({ loads, error }: { loads: LoadListItem[]; error: string | null }) => {
    if (error) {
        return (
            <div className="panel">
                <p className="text-sm text-white-dark">{error}</p>
            </div>
        );
    }

    if (loads.length === 0) {
        return (
            <div className="panel">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">No loads yet</h2>
                <p className="mt-2 text-white-dark">Import a rate confirmation PDF, or try the synthetic sample, and the saved load will show up here.</p>
                <Link href="/loads/import" className="btn btn-primary mt-4 inline-flex min-h-12 text-base">
                    Import rate confirmation
                </Link>
            </div>
        );
    }

    return (
        <>
            <div className="space-y-4 md:hidden">
                {loads.map((load) => (
                    <article key={load.id} className="panel">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <p className="text-lg font-bold text-black dark:text-white-light">{load.loadNumber || 'No FB#'}</p>
                                <p className="mt-1 text-sm text-white-dark">{lane(load)}</p>
                            </div>
                            <span className="badge bg-primary">{STATUS_LABELS[load.status] ?? load.status}</span>
                        </div>
                        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                            <div>
                                <dt className="text-white-dark">Pickup</dt>
                                <dd className="font-semibold text-black dark:text-white-light">{formatIsoDate(load.pickupDate)}</dd>
                            </div>
                            <div>
                                <dt className="text-white-dark">BCO gross</dt>
                                <dd className="font-semibold text-black dark:text-white-light">{formatCents(load.bcoGrossCents)}</dd>
                            </div>
                            <div>
                                <dt className="text-white-dark">RPM</dt>
                                <dd className="font-semibold text-black dark:text-white-light">{formatRpm(load.rpm)}</dd>
                            </div>
                        </dl>
                        <div className="mt-4">{load.documentId ? <ViewPdfButton documentId={load.documentId} /> : <p className="text-sm text-white-dark">No PDF attached</p>}</div>
                    </article>
                ))}
            </div>
            <div className="panel hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                    <thead>
                        <tr className="border-b border-white-light text-white-dark dark:border-[#17263c]">
                            <th className="px-2 py-3 font-semibold">FB#</th>
                            <th className="px-2 py-3 font-semibold">Lane</th>
                            <th className="px-2 py-3 font-semibold">Pickup</th>
                            <th className="px-2 py-3 font-semibold">Status</th>
                            <th className="px-2 py-3 font-semibold">BCO gross</th>
                            <th className="px-2 py-3 font-semibold">RPM</th>
                            <th className="px-2 py-3 font-semibold">PDF</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loads.map((load) => (
                            <tr key={load.id} className="border-b border-white-light last:border-0 dark:border-[#17263c]">
                                <td className="px-2 py-3 font-semibold text-black dark:text-white-light">{load.loadNumber || '—'}</td>
                                <td className="px-2 py-3">{lane(load)}</td>
                                <td className="px-2 py-3">{formatIsoDate(load.pickupDate)}</td>
                                <td className="px-2 py-3">{STATUS_LABELS[load.status] ?? load.status}</td>
                                <td className="px-2 py-3">{formatCents(load.bcoGrossCents)}</td>
                                <td className="px-2 py-3">{formatRpm(load.rpm)}</td>
                                <td className="px-2 py-3">{load.documentId ? <ViewPdfButton documentId={load.documentId} /> : <span className="text-white-dark">No PDF</span>}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </>
    );
};

export default LoadList;
