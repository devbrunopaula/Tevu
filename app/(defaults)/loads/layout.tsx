import { LoadsShell } from '@/components/loads/loads-shell';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Loads',
};

export default async function LoadsLayout({ children }: { children: React.ReactNode }) {
    const access = await requireAccess('/loads');
    return <LoadsShell role={access.role}>{children}</LoadsShell>;
}