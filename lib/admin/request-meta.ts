import { headers } from 'next/headers';

export function adminRequestMeta() {
    const incoming = headers();
    const forwarded = incoming.get('x-forwarded-for')?.split(',')[0]?.trim() ?? incoming.get('x-real-ip');
    return {
        ip: forwarded || null,
        userAgent: incoming.get('user-agent'),
        requestId: incoming.get('x-request-id') || incoming.get('x-tevu-request-id') || crypto.randomUUID(),
    };
}
