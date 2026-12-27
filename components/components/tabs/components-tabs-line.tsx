'use client';

export type LineTab = {
    id: string;
    label: string;
};

/** Vristo horizontal line tabs: baseline with a secondary underline on the active tab. */
export function ComponentsTabsLine({ tabs, activeId, onChange }: { tabs: readonly LineTab[]; activeId: string; onChange: (id: string) => void }) {
    return (
        <div className="flex flex-wrap border-b border-white-light dark:border-[#191e3a]" role="tablist">
            {tabs.map((tab) => {
                const selected = tab.id === activeId;
                return (
                    <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        id={`contact-tab-${tab.id}`}
                        aria-selected={selected}
                        aria-controls={`contact-panel-${tab.id}`}
                        className={`relative -mb-px border-b-2 p-3.5 py-2 text-sm font-semibold hover:text-secondary ${selected ? 'border-secondary text-secondary' : 'border-transparent text-[#0e1726] dark:text-white-dark'}`}
                        onClick={() => onChange(tab.id)}
                    >
                        {tab.label}
                    </button>
                );
            })}
        </div>
    );
}
