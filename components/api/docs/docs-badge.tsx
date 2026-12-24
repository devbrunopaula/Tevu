import type { EndpointStatus } from '@/lib/api/v1/docs-content';

export function StatusBadge({ status }: { status: EndpointStatus }) {
    const live = status === 'live';
    return (
        <span
            className={
                live
                    ? 'inline-flex items-center rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300'
                    : 'inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-200'
            }
        >
            {live ? 'Live' : 'Planned'}
        </span>
    );
}

export function MethodBadge({ method }: { method: string }) {
    const tone: Record<string, string> = {
        GET: 'bg-sky-500/15 text-sky-800 dark:text-sky-200',
        POST: 'bg-violet-500/15 text-violet-800 dark:text-violet-200',
        PATCH: 'bg-orange-500/15 text-orange-800 dark:text-orange-200',
        DELETE: 'bg-rose-500/15 text-rose-800 dark:text-rose-200',
    };
    return (
        <span className={`inline-flex min-w-[3.25rem] justify-center rounded px-1.5 py-0.5 font-mono text-xs font-bold ${tone[method] ?? 'bg-slate-500/15'}`}>
            {method}
        </span>
    );
}