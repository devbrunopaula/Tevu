import { authorizeBrunoAdmin } from '@/lib/assistant/admin';
import { apiError } from '@/lib/api/v1/errors';
import { getAccessContext } from '@/lib/auth/session';
import { extractPdfText } from '@/lib/ratecon-pdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
    const access = await getAccessContext();
    const denied = authorizeBrunoAdmin(access.role, access.user?.id ?? null);
    if (denied) {
        return denied;
    }

    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) {
        return apiError(400, 'invalid_request', 'Choose a PDF or text guide.');
    }
    if (file.size > MAX_BYTES) {
        return apiError(400, 'invalid_request', 'Keep guides under 8 MB.');
    }
    const name = file.name || 'guide';
    const type = file.type || '';
    const bytes = new Uint8Array(await file.arrayBuffer());
    let text = '';
    try {
        if (type.includes('pdf') || name.toLowerCase().endsWith('.pdf')) {
            text = await extractPdfText(bytes);
        } else {
            text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        }
    } catch {
        return apiError(400, 'invalid_request', 'That guide could not be read.');
    }
    const trimmed = text.replace(/\u0000/g, '').trim().slice(0, 20000);
    if (!trimmed) {
        return apiError(400, 'invalid_request', 'That file did not contain readable text.');
    }
    return Response.json({ data: { text: trimmed, name } }, { headers: { 'cache-control': 'no-store' } });
}
