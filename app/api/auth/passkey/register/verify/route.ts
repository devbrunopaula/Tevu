import { passkeyErrorResponse, passkeyJson } from '@/lib/auth/passkey-error';
import { verifyRegistration } from '@/lib/auth/passkeys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    try {
        return passkeyJson(await verifyRegistration(request));
    } catch (error) {
        return passkeyErrorResponse(error);
    }
}
