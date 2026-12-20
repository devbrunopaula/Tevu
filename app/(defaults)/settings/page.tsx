import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
    title: 'Settings',
};

export default async function SettingsPage() {
    await requireAccess('/settings');
    redirect('/settings/account');
}
