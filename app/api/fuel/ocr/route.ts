import { handleFuelOcrJsonRequest } from '@/lib/fuel-ocr';
import { resolveFuelOcrGate } from '@/lib/fuel/ocr-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function readJson(request: Request): Promise<unknown> {
    try {
        return await request.json();
    } catch {
        return null;
    }
}

export async function POST(request: Request) {
    const gate = await resolveFuelOcrGate(request);
    return handleFuelOcrJsonRequest({ body: await readJson(request), gate });
}