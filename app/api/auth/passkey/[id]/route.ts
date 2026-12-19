import { passkeyErrorResponse, passkeyJson } from '@/lib/auth/passkey-error';
import { deletePasskey } from '@/lib/auth/passkeys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
    try {
        return passkeyJson(await deletePasskey(params.id));
    } catch (error) {
        return passkeyErrorResponse(error);
    }
}
