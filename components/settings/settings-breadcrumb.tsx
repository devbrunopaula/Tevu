import Link from 'next/link';

export function SettingsBreadcrumb({ current: _current }: { current: 'costs' | 'account' }) {
    return (
        <Link href="/settings" className="tevu-page-back">
            ← Back to Settings
        </Link>
    );
}
