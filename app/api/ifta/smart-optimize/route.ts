import { requireIftaRouteCompareApi } from '@/lib/ifta/access';
import { routeCompareFailureResponse } from '@/lib/ifta/handlers';
import { runSmartOptimize } from '@/lib/ifta/smart-optimize';
import { getAccessContext } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    const gate = await requireIftaRouteCompareApi();
    if (gate.response) {
        return gate.response;
    }
    const access = await getAccessContext();
    const role = access.role ?? 'unassigned';
    let body: unknown = null;
    try {
        body = await request.json();
    } catch {
        body = null;
    }
    try {
        const result = await runSmartOptimize({ tenantId: gate.actor.tenantId, role, body });
        return Response.json(result);
    } catch (error) {
        return routeCompareFailureResponse(error);
    }
}
