import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { scanLoadScreenshot, scanLoadScreenshots, type ScanScreenshotInput } from '@/lib/freight-intel/scan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ScanBody = {
    imageBase64?: string;
    mimeType?: string;
    images?: ScanScreenshotInput[];
};

export async function POST(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) return gate.response;
    let body: ScanBody = {};
    try {
        body = (await request.json()) as ScanBody;
    } catch {
        return Response.json({ error: 'Upload a load-board screenshot.' }, { status: 400 });
    }
    const images = Array.isArray(body.images)
        ? body.images
        : body.imageBase64
          ? [{ imageBase64: body.imageBase64, mimeType: body.mimeType ?? 'image/jpeg' }]
          : [];
    if (images.length === 1 && !Array.isArray(body.images)) {
        const outcome = await scanLoadScreenshot(images[0]!);
        if (!outcome.ok) {
            return Response.json({ error: outcome.error }, { status: outcome.status });
        }
        return Response.json({ data: outcome.result });
    }
    const outcome = await scanLoadScreenshots({ images });
    if (!outcome.ok) {
        return Response.json({ error: outcome.error, screenshots: outcome.screenshots }, { status: outcome.status });
    }
    return Response.json({ data: outcome.result, screenshots: outcome.screenshots });
}
