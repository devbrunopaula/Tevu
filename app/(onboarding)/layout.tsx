import { loginRedirect, safeNextPath } from '@/lib/auth/access';
import { getAccessContext } from '@/lib/auth/session';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function OnboardingRouteLayout({ children }: { children: React.ReactNode }) {
    const access = await getAccessContext();
    if (!access.configured) {
        redirect('/setup');
    }
    if (!access.user) {
        redirect(loginRedirect(safeNextPath(headers().get('x-dashve-pathname'))));
    }
    return <>{children}</>;
}