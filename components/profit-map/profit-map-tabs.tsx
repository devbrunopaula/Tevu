import Link from 'next/link';

export function ProfitMapTabs({ view }: { view: 'loads' | 'agents' }) {
    return (
        <div className="mb-2.5 flex w-full min-w-0 flex-nowrap items-stretch gap-1 border-b border-[#e0e6ed] dark:border-[#1b2e4b]" role="tablist" aria-label="Profit Map sections">
            <Link
                href="/profit-map"
                role="tab"
                aria-selected={view === 'loads'}
                aria-current={view === 'loads' ? 'page' : undefined}
                className={`relative -mb-px inline-flex items-center border-b-2 px-3 py-2 text-[13px] ${
                    view === 'loads' ? 'border-primary font-bold text-primary' : 'border-transparent font-semibold text-[#888ea8] hover:text-primary'
                }`}
            >
                Profit Map
            </Link>
            <Link
                href="/profit-map?view=agents"
                role="tab"
                aria-selected={view === 'agents'}
                aria-current={view === 'agents' ? 'page' : undefined}
                className={`relative -mb-px inline-flex items-center border-b-2 px-3 py-2 text-[13px] ${
                    view === 'agents' ? 'border-primary font-bold text-primary' : 'border-transparent font-semibold text-[#888ea8] hover:text-primary'
                }`}
            >
                Agent Profit Map
            </Link>
        </div>
    );
}
