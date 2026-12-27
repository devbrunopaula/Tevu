import { buildApiStatusPayload } from '@/lib/api/v1/status';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    const body = buildApiStatusPayload(request);
    return Response.json(body, {
        headers: {
            'cache-control': 'public, max-age=60',
        },
    });
}