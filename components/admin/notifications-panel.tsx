'use client';

import { markNotificationsReadAction } from '@/lib/admin/platform-actions';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';

export default function NotificationsPanel({
    rows,
}: {
    rows: Array<{ id: string; kind: string; title: string; body: string; tenant_id: string | null; created_at: string; read_at: string | null }>;
}) {
    async function markRead() {
        const result = await markNotificationsReadAction();
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
    }

    return (
        <div className="space-y-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h1 className="text-2xl font-bold">Notifications</h1>
                    <p className="text-sm text-white-dark">In-app alerts for new signups, failed payments, and error spikes.</p>
                </div>
                <button type="button" className="btn btn-outline-primary" onClick={() => void markRead()}>
                    Mark all read
                </button>
            </div>
            <div className="panel space-y-2">
                {rows.length === 0 ? <p className="text-sm text-white-dark">No admin alerts yet.</p> : null}
                {rows.map((row) => (
                    <div key={row.id} className="border-t border-[#e0e6ed] py-2 first:border-t-0">
                        <p className="font-semibold">{row.title}</p>
                        <p className="text-sm text-white-dark">{row.body}</p>
                        {row.tenant_id ? (
                            <Link href={`/admin/accounts/${row.tenant_id}`} className="text-sm font-semibold text-primary">
                                Open account
                            </Link>
                        ) : null}
                    </div>
                ))}
            </div>
        </div>
    );
}
