import { TEVU_ROBOTS_TXT } from '@/lib/seo/site';
import { NextResponse } from 'next/server';

export function GET() {
    return new NextResponse(TEVU_ROBOTS_TXT, {
        status: 200,
        headers: {
            'content-type': 'text/plain; charset=utf-8',
            'cache-control': 'public, max-age=3600',
        },
    });
}