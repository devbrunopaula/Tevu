'use client';

import { CORE_SIGNED_IN_ROUTES } from '@/lib/navigation/core-routes';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function RoutePrefetch() {
    const router = useRouter();

    useEffect(() => {
        for (const href of CORE_SIGNED_IN_ROUTES) {
            router.prefetch(href);
        }
    }, [router]);

    return null;
}
