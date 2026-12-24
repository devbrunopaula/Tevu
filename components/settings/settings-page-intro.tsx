'use client';

import Link from 'next/link';

export function SettingsPageIntro({ current, title, description }: { current: string; title?: string; description?: string }) {
    // /settings/account is the Settings landing page (redirect target of /settings): it keeps the Loads-style
    // "Dashboard / Settings" breadcrumb. Every other Settings page is a sub-page with a single parent back link.
    const isLanding = current === 'Account';
    return (
        <div className="tevu-page-header">
            {isLanding ? (
                <ul className="tevu-page-breadcrumb">
                    <li>
                        <Link href="/" className="text-primary hover:underline">
                            Dashboard
                        </Link>
                    </li>
                    <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                        <span className="text-white-dark">Settings</span>
                    </li>
                </ul>
            ) : (
                <Link href="/settings" className="tevu-page-back">
                    ← Back to Settings
                </Link>
            )}
            {isLanding ? <h1 className="tevu-page-title">Settings</h1> : title ? <h1 className="tevu-page-title">{title}</h1> : null}
            {description ? <p className="mt-2 max-w-3xl text-white-dark">{description}</p> : null}
        </div>
    );
}
