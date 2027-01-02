import { logAppError } from '@/lib/errors/log';
import { getAccessContext } from '@/lib/auth/session';
import { NextResponse } from 'next/server';

const hits = new Map<string, { count: number; reset: number }>();

function limited(key: string) {
    const now = Date.now();
    const current = hits.get(key);
    if (!current || current.reset < now) {
        hits.set(key, { count: 1, reset: now + 60_000 });
        return false;
    }
    current.count += 1;
    return current.count > 30;
}

export async function POST(request: Request) {
    const access = await getAccessContext();
    const requestId = request.headers.get('x-request-id') || crypto.randomUUID();
    const rateKey = access.user?.id ?? request.headers.get('x-forwarded-for') ?? 'anon';
    if (limited(rateKey)) {
        return NextResponse.json({ error: 'Too many error reports.', requestId }, { status: 429 });
    }

    let body: { message?: string; name?: string; stack?: string; route?: string; source?: string };
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'Invalid request.', requestId }, { status: 400 });
    }

    await logAppError({
        tenantId: access.tenant?.id ?? null,
        userId: access.user?.id ?? null,
        source: body.source === 'client' ? 'client' : 'server',
        route: body.route ?? null,
        httpMethod: 'POST',
        errorName: body.name ?? 'Error',
        message: body.message ?? 'Unknown error',
        stack: body.stack ?? null,
        requestId,
        userAgent: request.headers.get('user-agent'),
    });

    return NextResponse.json({ ok: true, requestId }, { headers: { 'cache-control': 'no-store' } });
}

export async function GET() {
    return NextResponse.json({ error: 'Method not allowed.' }, { status: 405 });
}

export async function DELETE() {
    return NextResponse.json({ error: 'Method not allowed.' }, { status: 405 });
}
