import Link from 'next/link';

const tabs = [
    { href: '/loads', id: 'list', label: 'Saved loads' },
    { href: '/loads/import', id: 'import', label: 'Import rate confirmation' },
] as const;

const LoadsTabs = ({ current }: { current: (typeof tabs)[number]['id'] }) => {
    return (
        <div className="mb-6 flex flex-col gap-2 sm:flex-row">
            {tabs.map((tab) => {
                const active = tab.id === current;
                return (
                    <Link
                        key={tab.href}
                        href={tab.href}
                        className={`inline-flex min-h-14 items-center justify-center rounded-md px-4 text-base font-semibold ${
                            active ? 'bg-primary text-white' : 'border border-white-light bg-white text-black dark:border-[#17263c] dark:bg-black dark:text-white-light'
                        }`}
                        aria-current={active ? 'page' : undefined}
                    >
                        {tab.label}
                    </Link>
                );
            })}
        </div>
    );
};

export default LoadsTabs;
