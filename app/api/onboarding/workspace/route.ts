import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { NextResponse } from 'next/server';

/** @deprecated Tenant creation moved to POST /api/onboarding/complete after the draft is finished. */
export async function POST() {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    return NextResponse.json(
        {
            error: 'Workspace is created when you finish onboarding. Save progress with PATCH /api/onboarding/draft instead.',
        },
        { status: 410 },
    );
}
