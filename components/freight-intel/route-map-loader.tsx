'use client';

import dynamic from 'next/dynamic';

export const RouteMapLoader = dynamic(() => import('@/components/freight-intel/route-map').then((mod) => mod.RouteMap), {
    ssr: false,
    loading: () => <div className="h-full w-full bg-[#e8eef3] dark:bg-[#0e1726]" />,
});
