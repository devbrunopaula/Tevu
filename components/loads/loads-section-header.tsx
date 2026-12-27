'use client';

import { LoadsPageActions } from '@/components/loads/loads-page-actions';
import { LOADS_PAGE_TITLE, LoadsTabHeader } from '@/components/loads/loads-tab-header';
import Link from 'next/link';

export function LoadsSectionHeader({ title, actions = false }: { title: string; actions?: boolean }) {
    const isSubpage = title.trim().toLowerCase() !== 'loads';
    return (
        <LoadsTabHeader
            title={
                <div>
                    {isSubpage ? null : (
                        <ul className="tevu-page-breadcrumb">
                            <li>
                                <Link href="/" className="text-primary hover:underline">
                                    Dashboard
                                </Link>
                            </li>
                            <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                                <span className="text-white-dark">{title}</span>
                            </li>
                        </ul>
                    )}
                    <h1 className={LOADS_PAGE_TITLE}>{title}</h1>
                </div>
            }
            actions={actions ? () => <LoadsPageActions /> : undefined}
        />
    );
}
