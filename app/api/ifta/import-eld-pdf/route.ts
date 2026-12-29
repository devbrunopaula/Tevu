import { requireIftaRouteCompareApi } from '@/lib/ifta/access';
import { applyMotiveEldImport, previewMotiveEldPdf, previewSampleMotiveEld } from '@/lib/ifta/eld-import';
import { routeCompareFailureResponse } from '@/lib/ifta/handlers';
import { motiveFeedLocks } from '@/lib/integrations/motive/locks';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    const gate = await requireIftaRouteCompareApi();
    if (gate.response) {
        return gate.response;
    }
    const locks = await motiveFeedLocks(gate.actor.tenantId);
    if (locks.ifta) {
        return Response.json({ error: 'Synced automatically from Motive.' }, { status: 409 });
    }
    const contentType = request.headers.get('content-type') ?? '';
    try {
        if (contentType.includes('application/json')) {
            const body = (await request.json()) as { apply?: boolean; preview?: unknown; sample?: boolean; gallonsByStop?: Record<string, number> };
            if (body.sample) {
                return Response.json(await previewSampleMotiveEld(gate.actor.tenantId));
            }
            if (body.apply && body.preview && typeof body.preview === 'object') {
                const saved = await applyMotiveEldImport({
                    tenantId: gate.actor.tenantId,
                    preview: body.preview as Awaited<ReturnType<typeof previewMotiveEldPdf>>,
                    gallonsByStop: body.gallonsByStop,
                });
                return Response.json(saved);
            }
            return Response.json({ error: 'Upload a PDF or apply a reviewed preview.' }, { status: 400 });
        }

        const form = await request.formData();
        const file = form.get('file');
        if (!(file instanceof File)) {
            return Response.json({ error: 'Choose an ELD PDF to import.' }, { status: 400 });
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const preview = await previewMotiveEldPdf(gate.actor.tenantId, bytes);
        return Response.json(preview);
    } catch (error) {
        return routeCompareFailureResponse(error);
    }
}
