import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { resolveLocationLabel } from '@/lib/freight-intel/location-resolve';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) return gate.response;
    let body: { label?: string } = {};
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return Response.json({ error: 'Send a location label.' }, { status: 400 });
    }
    const label = body.label?.trim() ?? '';
    if (!label) {
        return Response.json({ error: 'Send a location label.' }, { status: 400 });
    }
    const data = await resolveLocationLabel(label);
    if (!data) {
        return Response.json({ error: 'Could not resolve that location.' }, { status: 422 });
    }
    return Response.json({ data });
}