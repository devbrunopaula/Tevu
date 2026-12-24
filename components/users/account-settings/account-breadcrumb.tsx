import Link from 'next/link';

export function AccountBreadcrumb({ current }: { current: 'profile' | 'account_settings' }) {
    const href = current === 'account_settings' ? '/settings' : '/';
    const label = current === 'account_settings' ? '← Back to Settings' : '← Back to Dashboard';
    return (
        <Link href={href} className="tevu-page-back">
            {label}
        </Link>
    );
}
