import { verifyAuthentication } from '@/lib/auth/passkeys';
import { passkeyErrorResponse, passkeyJson } from '@/lib/auth/passkey-error';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    try {
        return passkeyJson(await verifyAuthentication(request));
    } catch (error) {
        return passkeyErrorResponse(error);
    }
}
