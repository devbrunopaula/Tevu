import Link from 'next/link';

export function LoadsPageActions({ className = '' }: { className?: string }) {
    return (
        <div className={`flex min-w-0 flex-wrap items-stretch justify-end gap-2 sm:flex-nowrap ${className}`.trim()}>
            <Link href="/loads/import" className="btn btn-primary min-h-[44px] min-w-0 flex-1 whitespace-nowrap px-3 text-xs sm:flex-none sm:px-4 sm:text-sm">
                + New Load
            </Link>
            <Link href="/loads/import" className="btn btn-outline-primary min-h-[44px] min-w-0 flex-1 whitespace-nowrap px-3 text-xs sm:flex-none sm:px-4 sm:text-sm">
                Import rate confirmation
            </Link>
        </div>
    );
}