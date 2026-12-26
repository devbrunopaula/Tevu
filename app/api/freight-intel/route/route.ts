import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { buildFreightRoute } from '@/lib/freight-intel/routing';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) return gate.response;
    let body: { pickup?: string; dropoff?: string; deadheadMiles?: number; homeHint?: string | null } = {};
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return Response.json({ error: 'Send pickup and drop-off.' }, { status: 400 });
    }
    const pickup = body.pickup?.trim() ?? '';
    const dropoff = body.dropoff?.trim() ?? '';
    if (!pickup || !dropoff) {
        return Response.json({ error: 'Send pickup and drop-off.' }, { status: 400 });
    }
    const route = await buildFreightRoute({
        pickup,
        dropoff,
        deadheadMiles: Number(body.deadheadMiles) || 0,
        homeHint: body.homeHint ?? (pickup.toLowerCase().includes('pooler') ? 'Jacksonville, FL' : pickup.toLowerCase().includes('savannah') ? 'Midway, GA' : null),
    });
    if (!route) {
        return Response.json({ error: 'Could not plot that route.' }, { status: 422 });
    }
    return Response.json({ data: route });
}
