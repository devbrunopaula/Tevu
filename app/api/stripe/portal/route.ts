import { postPortal } from '@/lib/stripe/handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Hosted Customer Portal is retired. Billing lives in Settings. */
export async function POST() {
    return postPortal();
}
