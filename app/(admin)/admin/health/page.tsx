import { fetchPlatformHealth } from '@/lib/admin/platform';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Platform Health' };
export const dynamic = 'force-dynamic';

export default async function HealthPage() {
    await requirePlatformStaff();
    const health = await fetchPlatformHealth();
    const cards = [
        ['Database', health.dbOk ? `Healthy · ${health.dbMs} ms` : 'Unavailable'],
        ['Auth', health.authOk ? `Healthy · ${health.authMs} ms` : 'Unavailable'],
        ['Storage', health.storageOk ? `${health.bucketCount} buckets` : 'Unavailable'],
        ['Errors · 24h', String(health.errorCount)],
        ['Payment webhook', health.webhookConfigured ? 'Secret configured' : 'Secret missing'],
    ];
    return (
        <div className="space-y-[10px]">
            <div>
                <h1 className="text-2xl font-bold">Platform Health</h1>
                <p className="text-sm text-white-dark">Database, auth, storage, error rate, and webhook status.</p>
            </div>
            <div className="grid gap-[10px] md:grid-cols-3">
                {cards.map(([label, value]) => (
                    <div key={label} className="panel">
                        <p className="text-sm text-white-dark">{label}</p>
                        <p className="text-xl font-bold">{value}</p>
                    </div>
                ))}
            </div>
            <div className="panel overflow-x-auto">
                <h2 className="mb-2 font-semibold">Recent errors</h2>
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">Time</th>
                            <th>Route</th>
                            <th>Error</th>
                        </tr>
                    </thead>
                    <tbody>
                        {health.recentErrors.map((row) => (
                            <tr key={`${row.created_at}-${row.route}`} className="border-t border-[#e0e6ed]">
                                <td className="py-2">{new Date(row.created_at).toLocaleString('en-US')}</td>
                                <td>{row.route ?? '—'}</td>
                                <td>{row.message ?? '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {health.recentErrors.length === 0 ? <p className="text-sm text-white-dark">No errors in the last 24 hours.</p> : null}
            </div>
        </div>
    );
}
