import { hostFromForwardedHeaders, shouldNoIndexSeoHost } from '@/lib/seo/hosts';
import { NextResponse, type NextRequest } from 'next/server';

export function requestHostname(request: NextRequest): string {
    return hostFromForwardedHeaders(request.headers.get('x-forwarded-host'), request.headers.get('host'));
}

export function withStagingSeoHeaders(request: NextRequest, response: NextResponse): NextResponse {
    if (shouldNoIndexSeoHost(requestHostname(request))) {
        response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
    return response;
}