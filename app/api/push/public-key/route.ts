import { publicVapidStatus } from '@/lib/push/payload';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
    return Response.json(publicVapidStatus(process.env), {
        headers: { 'Cache-Control': 'no-store' },
    });
}
