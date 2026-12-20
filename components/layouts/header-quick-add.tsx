'use client';

import Dropdown from '@/components/dropdown';
import IconPlus from '@/components/icon/icon-plus';
import { IRootState } from '@/store';
import Tippy from '@tippyjs/react';
import Link from 'next/link';
import { useSelector } from 'react-redux';

const quickAddButtonClass =
    'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4361ee] p-0 text-white hover:bg-[#3651d4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4361ee]';

const menuPanelClass =
    'mt-0 min-w-[11rem] overflow-hidden rounded-md border border-[#e0e6ed] bg-white py-1 font-semibold shadow dark:border-[#1b2e4b] dark:bg-[#1b2e4b]';

const menuItemClass = 'block w-full px-4 py-2.5 text-left text-sm text-dark hover:bg-[#4361ee]/10 hover:text-[#4361ee] dark:text-white-dark dark:hover:text-[#4361ee]';

export const QUICK_ADD_ITEMS = [
    { label: 'New Load', href: '/loads/import' },
    { label: 'Log Fuel', href: '/fuel' },
    { label: 'Add Maintenance', href: '/maintenance' },
    { label: 'Import RateCon', href: '/loads/import' },
] as const;

export default function HeaderQuickAdd() {
    const isRtl = useSelector((state: IRootState) => state.themeConfig.rtlClass) === 'rtl';

    return (
        <div className="dropdown shrink-0" data-topbar-item="quick-add">
            <Tippy content="Quick Add" placement="bottom">
                <span className="inline-flex">
                    <Dropdown
                        offset={[0, 0]}
                        placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                        popperClassName="z-50"
                        btnClassName={quickAddButtonClass}
                        ariaLabel="Quick Add"
                        button={<IconPlus className="h-5 w-5" />}
                    >
                        <ul className={menuPanelClass} data-quick-add-menu="">
                            {QUICK_ADD_ITEMS.map((item) => (
                                <li key={item.label}>
                                    <Link href={item.href} className={menuItemClass}>
                                        {item.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </Dropdown>
                </span>
            </Tippy>
        </div>
    );
}