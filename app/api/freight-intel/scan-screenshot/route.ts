import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { scanLoadScreenshot } from '@/lib/freight-intel/scan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) return gate.response;
    let body: { imageBase64?: string; mimeType?: string } = {};
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return Response.json({ error: 'Upload a load-board screenshot.' }, { status: 400 });
    }
    const outcome = await scanLoadScreenshot({
        imageBase64: body.imageBase64 ?? '',
        mimeType: body.mimeType ?? 'image/jpeg',
    });
    if (!outcome.ok) {
        return Response.json({ error: outcome.error }, { status: outcome.status });
    }
    return Response.json({ data: outcome.result });
}
