import Link from 'next/link';

export function LoadsPageActions({ className = '' }: { className?: string }) {
    return (
        <div className={`flex min-w-0 flex-wrap items-stretch justify-end gap-2 sm:flex-nowrap ${className}`.trim()}>
            <Link href="/loads/import" className="btn btn-primary h-[38px] min-h-[38px] min-w-0 flex-1 whitespace-nowrap px-3 text-sm sm:flex-none sm:px-4">
                + New Load
            </Link>
            <Link href="/loads/import" className="btn btn-outline-primary h-[38px] min-h-[38px] min-w-0 flex-1 whitespace-nowrap px-3 text-sm sm:flex-none sm:px-4">
                Import rate confirmation
            </Link>
        </div>
    );
}