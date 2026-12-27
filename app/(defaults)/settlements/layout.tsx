import { SettlementsShell } from '@/components/settlements/settlements-shell';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Settlements',
};

export default async function SettlementsLayout({ children }: { children: React.ReactNode }) {
    const access = await requireAccess('/settlements');
    return <SettlementsShell role={access.role}>{children}</SettlementsShell>;
}
