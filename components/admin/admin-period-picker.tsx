'use client';

import Dropdown from '@/components/dropdown';
import IconCalendar from '@/components/icon/icon-calendar';
import IconCaretDown from '@/components/icon/icon-caret-down';

export default function AdminPeriodPicker({
    label,
    value,
    options,
    onChange,
    ariaLabel,
    compact = false,
}: {
    label: string;
    value: string;
    options: Array<{ value: string; label: string }>;
    onChange: (next: string) => void;
    ariaLabel: string;
    compact?: boolean;
}) {
    const displayLabel = compact ? label.replace(/^Last /, '') : label;
    return (
        <div className="dropdown inline-flex shrink-0">
            <Dropdown
                offset={[0, 4]}
                placement="bottom-end"
                btnClassName={
                    compact
                        ? 'inline-flex h-[28px] items-center gap-1 rounded-lg border border-[#e0e6ed] bg-white px-2 text-[11px] font-bold text-[#515365] hover:border-primary dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-[#a0a8c0]'
                        : 'inline-flex h-[30px] items-center gap-1.5 rounded-lg border border-[#e0e6ed] bg-white px-3 text-[13px] font-bold text-[#515365] hover:border-primary dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-[#a0a8c0]'
                }
                closeOnContentClick
                ariaLabel={ariaLabel}
                button={
                    <>
                        <IconCalendar className={compact ? 'hidden h-[15px] w-[15px] shrink-0 sm:block' : 'h-[15px] w-[15px] shrink-0'} />
                        <span>{displayLabel}</span>
                        <IconCaretDown className="h-3.5 w-3.5 shrink-0 opacity-80" />
                    </>
                }
            >
                <ul className="!my-0 min-w-[150px]">
                    {options.map((option) => (
                        <li key={option.value}>
                            <button type="button" className={option.value === value ? '!text-primary' : ''} onClick={() => onChange(option.value)}>
                                {option.label}
                            </button>
                        </li>
                    ))}
                </ul>
            </Dropdown>
        </div>
    );
}
