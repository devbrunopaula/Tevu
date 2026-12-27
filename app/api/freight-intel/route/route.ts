import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { buildFreightRoute } from '@/lib/freight-intel/routing';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) return gate.response;
    let body: { pickup?: string; dropoff?: string; deadheadMiles?: number; deadheadFrom?: string | null } = {};
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return Response.json({ error: 'Send a pickup city.' }, { status: 400 });
    }
    const pickup = body.pickup?.trim() ?? '';
    const dropoff = body.dropoff?.trim() ?? '';
    const deadheadFrom = body.deadheadFrom?.trim() ?? '';
    if (!pickup || (!dropoff && !deadheadFrom)) {
        return Response.json({ error: 'Send a pickup and a drop-off or deadhead origin.' }, { status: 400 });
    }
    const route = await buildFreightRoute({
        pickup,
        dropoff: dropoff || null,
        deadheadMiles: Number(body.deadheadMiles) || 0,
        deadheadFrom: deadheadFrom || null,
    });
    if (!route) {
        return Response.json({ error: 'Could not plot that route.' }, { status: 422 });
    }
    return Response.json({ data: route });
}
