'use client';

import { AuthSubmit } from '@/components/auth/auth-field';
import { ONBOARDING_BILLING_CAPTION, ONBOARDING_PLAN_CARDS, ONBOARDING_PLAN_CTA } from '@/lib/onboarding/plans';
import { isValidWorkspaceSlug, slugifyWorkspaceInput, workspaceSlugAvailabilityMessage } from '@/lib/onboarding/slug';
import type { SubscriptionPlanTier } from '@/lib/billing/subscription';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState } from 'react';

const OnboardingProgress = ({ step }: { step: 1 | 2 }) => (
    <ol className="mb-6 flex items-center justify-center gap-3 text-sm font-semibold">
        <li className={`flex items-center gap-2 ${step === 1 ? 'text-primary' : 'text-success'}`}>
            <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${step === 1 ? 'bg-primary text-white' : 'bg-success text-white'}`}>1</span>
            Workspace
        </li>
        <span className="h-px w-8 bg-[#e0e6ed]" />
        <li className="flex items-center gap-2 text-white-dark">
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#e0e6ed] text-xs font-bold">2</span>
            Launch
        </li>
    </ol>
);

const WorkspaceOnboardingForm = () => {
    const router = useRouter();
    const [companyName, setCompanyName] = useState('');
    const [slug, setSlug] = useState('');
    const [slugTouched, setSlugTouched] = useState(false);
    const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
    const [slugChecking, setSlugChecking] = useState(false);
    const [plan, setPlan] = useState<SubscriptionPlanTier>('fleet');
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (!slugTouched && companyName.trim()) {
            setSlug(slugifyWorkspaceInput(companyName));
        }
    }, [companyName, slugTouched]);

    useEffect(() => {
        if (debounceRef.current) {
            clearTimeout(debounceRef.current);
        }
        const localMessage = workspaceSlugAvailabilityMessage(slug);
        if (localMessage || !isValidWorkspaceSlug(slug)) {
            setSlugAvailable(null);
            setSlugChecking(false);
            return;
        }
        setSlugChecking(true);
        debounceRef.current = setTimeout(() => {
            void fetch(`/api/onboarding/slug?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' })
                .then(async (response) => {
                    const payload = (await response.json()) as { available?: boolean };
                    setSlugAvailable(Boolean(payload.available));
                })
                .catch(() => setSlugAvailable(null))
                .finally(() => setSlugChecking(false));
        }, 350);
        return () => {
            if (debounceRef.current) {
                clearTimeout(debounceRef.current);
            }
        };
    }, [slug]);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setError(null);
        if (!companyName.trim()) {
            setError('Enter your company legal name.');
            return;
        }
        const slugMessage = workspaceSlugAvailabilityMessage(slug);
        if (slugMessage || !slugAvailable) {
            setError(slugMessage ?? 'Choose an available workspace URL.');
            return;
        }
        setPending(true);
        const response = await fetch('/api/onboarding/workspace', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: companyName.trim(), slug, planTier: plan }),
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setPending(false);
        if (!response.ok) {
            setError(payload?.error ?? 'Could not create your workspace. Try again.');
            return;
        }
        router.push('/onboarding/launch');
        router.refresh();
    };

    const slugSuffixError = workspaceSlugAvailabilityMessage(slug);
    const slugStatus =
        slugChecking ? 'Checking…' : slugAvailable === true ? 'Available' : slugAvailable === false ? 'Unavailable' : slugSuffixError;

    return (
        <form onSubmit={submit} noValidate className="dark:text-white">
            <div className="mb-6 inline-flex w-full justify-center">
                <span className="rounded-full bg-success/15 px-4 py-1.5 text-center text-sm font-semibold text-success">14-Day Free Trial — No Credit Card Needed</span>
            </div>
            <OnboardingProgress step={1} />
            <section>
                <h2 className="text-lg font-bold text-black dark:text-white-light">Create your workspace</h2>
                <div className="mt-4 space-y-4">
                    <div>
                        <label htmlFor="company-legal-name">Company Legal Name</label>
                        <input
                            id="company-legal-name"
                            className="form-input"
                            value={companyName}
                            onChange={(event) => setCompanyName(event.target.value)}
                            placeholder="Acme Freight LLC"
                            disabled={pending}
                        />
                    </div>
                    <div>
                        <label htmlFor="workspace-url">Workspace URL</label>
                        <div className="flex">
                            <input
                                id="workspace-url"
                                className="form-input !rounded-e-none"
                                value={slug}
                                onChange={(event) => {
                                    setSlugTouched(true);
                                    setSlug(slugifyWorkspaceInput(event.target.value));
                                }}
                                placeholder="acme-freight"
                                disabled={pending}
                                aria-describedby="workspace-url-status"
                            />
                            <span className="flex items-center whitespace-nowrap rounded-e border border-s-0 border-[#e0e6ed] bg-[#f9fafb] px-3 text-sm font-semibold text-white-dark dark:border-[#1b2e4b] dark:bg-[#121c2c]">
                                .tevu.app
                            </span>
                        </div>
                        <p id="workspace-url-status" className={`mt-1 text-sm font-semibold ${slugAvailable === false || slugSuffixError ? 'text-danger' : slugAvailable ? 'text-success' : 'text-white-dark'}`}>
                            {slugStatus}
                        </p>
                    </div>
                </div>
            </section>
            <section className="mt-6 max-sm:mt-6 sm:mt-6">
                <h2 className="mb-2.5 text-lg font-bold text-black dark:text-white-light max-sm:mb-2.5">Choose your plan</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-4 max-sm:gap-4">
                    {ONBOARDING_PLAN_CARDS.map((card) => {
                        const selected = plan === card.tier;
                        return (
                            <button
                                key={card.tier}
                                type="button"
                                className={`relative rounded-xl border p-4 text-start transition ${selected ? 'border-primary bg-primary/5 shadow-[0_0_0_1px_rgba(59,130,246,1)]' : 'border-[#e0e6ed] bg-white dark:border-[#1b2e4b]'} ${card.highlighted ? 'md:border-primary' : ''}`}
                                onClick={() => setPlan(card.tier)}
                                disabled={pending}
                            >
                                {card.badge ? (
                                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-success px-3 py-0.5 text-xs font-bold uppercase text-white">{card.badge}</span>
                                ) : null}
                                <p className="text-base font-bold text-black dark:text-white-light">{card.name}</p>
                                <p className="mt-1 text-2xl font-extrabold text-primary">
                                    {card.price}
                                    <span className="text-sm font-semibold text-white-dark">{card.period}</span>
                                </p>
                                <ul className="mt-3 space-y-1 text-sm text-white-dark">
                                    {card.features.map((feature) => (
                                        <li key={feature}>{feature}</li>
                                    ))}
                                </ul>
                            </button>
                        );
                    })}
                </div>
                <p className="mt-4 text-center text-sm text-white-dark">{ONBOARDING_BILLING_CAPTION}</p>
            </section>
            {error ? (
                <p role="alert" className="mt-4 text-sm font-semibold text-danger">
                    {error}
                </p>
            ) : null}
            <AuthSubmit label={ONBOARDING_PLAN_CTA} pendingLabel="Creating workspace…" pending={pending} className="!mt-6" />
        </form>
    );
};

export default WorkspaceOnboardingForm;