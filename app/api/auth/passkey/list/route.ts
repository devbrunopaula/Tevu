import { passkeyErrorResponse, passkeyJson } from '@/lib/auth/passkey-error';
import { listPasskeys } from '@/lib/auth/passkeys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        return passkeyJson(await listPasskeys());
    } catch (error) {
        return passkeyErrorResponse(error);
    }
}
