import { passkeyErrorResponse, passkeyJson } from '@/lib/auth/passkey-error';
import { registrationOptions } from '@/lib/auth/passkeys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    try {
        return passkeyJson(await registrationOptions(request));
    } catch (error) {
        return passkeyErrorResponse(error);
    }
}
