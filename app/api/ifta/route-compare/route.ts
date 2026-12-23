import { requireIftaRouteCompareApi } from '@/lib/ifta/access';
import { compareRoutesForLoad, listSavedTrips, routeCompareFailureResponse } from '@/lib/ifta/handlers';
import { getAccessContext } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function GET() {
    const gate = await requireIftaRouteCompareApi();
    if (gate.response) {
        return gate.response;
    }
    const access = await getAccessContext();
    const role = access.role ?? 'unassigned';
    try {
        const result = await listSavedTrips({ tenantId: gate.actor.tenantId, role });
        return Response.json(result);
    } catch (error) {
        return routeCompareFailureResponse(error);
    }
}

export async function POST(request: Request) {
    const gate = await requireIftaRouteCompareApi();
    if (gate.response) {
        return gate.response;
    }
    const access = await getAccessContext();
    const role = access.role ?? 'unassigned';
    const body = await readJson(request);
    try {
        const result = await compareRoutesForLoad({ tenantId: gate.actor.tenantId, role }, body);
        return Response.json(result);
    } catch (error) {
        return routeCompareFailureResponse(error);
    }
}

async function readJson(request: Request): Promise<unknown> {
    try {
        return await request.json();
    } catch {
        return null;
    }
}