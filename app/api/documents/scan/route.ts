import { handleDocumentScanJsonRequest, resolveDocumentScanGate } from '@/lib/documents/scan-handler';

export const runtime = 'nodejs';

async function readJson(request: Request): Promise<unknown> {
    try {
        return await request.json();
    } catch {
        return null;
    }
}

export async function POST(request: Request) {
    const gate = await resolveDocumentScanGate(request);
    return handleDocumentScanJsonRequest({ body: await readJson(request), gate });
}