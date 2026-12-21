import { requireAccess } from '@/lib/auth/session';
import { legacyAccountSettingsHref, searchParamsToQuery } from '@/lib/settings/navigation';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
    title: 'Account Settings',
};

export default async function UserAccountSettings({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
    await requireAccess('/users/user-account-settings');
    redirect(legacyAccountSettingsHref(searchParamsToQuery(searchParams)));
}
