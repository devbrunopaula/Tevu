import {
    firstIncompleteOnboardingPath,
    mergeOnboardingDraftAnswers,
    type OnboardingDraftAnswers,
    type OnboardingDraftStep,
} from '@/lib/onboarding/draft';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

const STEPS = new Set<OnboardingDraftStep>(['workspace', 'setup', 'launch']);

function emptyAnswers(): OnboardingDraftAnswers {
    return {};
}

export async function GET() {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    const supabase = createClient();
    const { data, error } = await supabase.from('onboarding_drafts').select('answers, current_step, created_at, updated_at, expires_at').eq('user_id', gate.user.id).maybeSingle();
    if (error) {
        return NextResponse.json({ error: 'Could not load onboarding draft.' }, { status: 500 });
    }
    if (!data) {
        return NextResponse.json(
            {
                draft: null,
                resumePath: '/onboarding',
            },
            { headers: { 'cache-control': 'no-store' } },
        );
    }

    const answers = (data.answers ?? {}) as OnboardingDraftAnswers;
  const currentStep = data.current_step as OnboardingDraftStep;
    return NextResponse.json(
        {
            draft: {
                answers,
                currentStep,
                createdAt: data.created_at,
                updatedAt: data.updated_at,
                expiresAt: data.expires_at,
            },
            resumePath: firstIncompleteOnboardingPath(answers, currentStep),
        },
        { headers: { 'cache-control': 'no-store' } },
    );
}

type PatchBody = {
    currentStep?: OnboardingDraftStep;
    answers?: Partial<OnboardingDraftAnswers>;
};

export async function PATCH(request: Request) {
    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return gate.response;
    }

    let body: PatchBody;
    try {
        body = (await request.json()) as PatchBody;
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    if (body.currentStep != null && !STEPS.has(body.currentStep)) {
        return NextResponse.json({ error: 'Invalid onboarding step.' }, { status: 400 });
    }

    const supabase = createClient();
    const { data: existing, error: readError } = await supabase.from('onboarding_drafts').select('answers, current_step').eq('user_id', gate.user.id).maybeSingle();
    if (readError) {
        return NextResponse.json({ error: 'Could not load onboarding draft.' }, { status: 500 });
    }

    const priorAnswers = (existing?.answers ?? emptyAnswers()) as OnboardingDraftAnswers;
    const nextAnswers = body.answers ? mergeOnboardingDraftAnswers(priorAnswers, body.answers) : priorAnswers;
    const nextStep = body.currentStep ?? (existing?.current_step as OnboardingDraftStep | undefined) ?? 'workspace';

    const upserted = await supabase.from('onboarding_drafts').upsert(
        {
            user_id: gate.user.id,
            answers: nextAnswers,
            current_step: nextStep,
        },
        { onConflict: 'user_id' },
    );

    if (upserted.error) {
        return NextResponse.json({ error: 'Could not save onboarding progress.' }, { status: 500 });
    }

    return NextResponse.json(
        {
            ok: true,
            resumePath: firstIncompleteOnboardingPath(nextAnswers, nextStep),
        },
        { headers: { 'cache-control': 'no-store' } },
    );
}