import IconCashBanknotes from '@/components/icon/icon-cash-banknotes';
import IconCreditCard from '@/components/icon/icon-credit-card';
import IconWheel from '@/components/icon/icon-wheel';
import type { ComponentType } from 'react';

const INTEGRATIONS: Array<{ title: string; description: string; Icon: ComponentType<{ className?: string }> }> = [
    {
        title: 'ELD / Telematics',
        description: 'Sync truck location, odometer, and IFTA miles from your ELD provider.',
        Icon: IconWheel,
    },
    {
        title: 'Fuel Cards',
        description: 'Import diesel and DEF purchases from your fuel card statements.',
        Icon: IconCreditCard,
    },
    {
        title: 'Accounting',
        description: 'Send settled loads and expenses to your accounting software through the API.',
        Icon: IconCashBanknotes,
    },
];

export function IntegrationsSettings() {
    return (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {INTEGRATIONS.map((item) => (
                <article key={item.title} className="panel flex h-full flex-col" data-integration-card={item.title}>
                    <div className="flex items-start justify-between gap-3">
                        <span className="inline-flex h-12 w-12 items-center justify-center rounded-md bg-primary/10 text-primary">
                            <item.Icon className="h-6 w-6" />
                        </span>
                        <span className="badge bg-primary/10 text-primary">Coming soon</span>
                    </div>
                    <h2 className="mt-4 text-lg font-semibold text-black dark:text-white-light">{item.title}</h2>
                    <p className="mt-2 flex-1 text-sm text-white-dark">{item.description}</p>
                    <button type="button" className="btn btn-outline-primary mt-6 w-full" disabled>
                        Available soon
                    </button>
                </article>
            ))}
        </div>
    );
}
