import Link from 'next/link';

export function SettingsBreadcrumb({ current }: { current: 'costs' | 'account' }) {
    const currentLabel = current === 'costs' ? 'Costs' : 'Account';
    return (
        <ul className="mb-5 flex space-x-2 rtl:space-x-reverse">
            <li>
                <Link href="/settings" className="text-primary hover:underline">
                    Settings
                </Link>
            </li>
            <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                <span className="text-white-dark">{currentLabel}</span>
            </li>
        </ul>
    );
}