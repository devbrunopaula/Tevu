import { postCheckout } from '@/lib/stripe/handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Hosted Checkout is retired. Plans start and change in Settings. */
export async function POST() {
    return postCheckout();
}
