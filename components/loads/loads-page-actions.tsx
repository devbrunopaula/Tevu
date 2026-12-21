import Link from 'next/link';

export function LoadsPageActions() {
    return (
        <div className="mb-4 flex w-full items-stretch justify-between gap-2 sm:mb-6">
            <Link href="/loads/import" className="btn btn-primary min-h-[44px] flex-1 whitespace-nowrap sm:flex-none">
                + New Load
            </Link>
            <Link href="/loads/import" className="btn btn-outline-primary min-h-[44px] flex-1 whitespace-nowrap sm:flex-none">
                Import rate confirmation
            </Link>
        </div>
    );
}