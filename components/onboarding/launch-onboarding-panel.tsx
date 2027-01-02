'use client';

import InviteTeamModal from '@/components/team/invite-team-modal';
import { AuthSubmit } from '@/components/auth/auth-field';
import SignupFlowProgress from '@/components/onboarding/signup-flow-progress';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

type LaunchOnboardingPanelProps = {
    workspaceSlug: string;
    tenantId: string | null;
};

const LaunchOnboardingPanel = ({ workspaceSlug, tenantId }: LaunchOnboardingPanelProps) => {
    const router = useRouter();
    const [pending, setPending] = useState(false);
    const [inviteOpen, setInviteOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const enterDashboard = async () => {
        setPending(true);
        setError(null);
        const response = await fetch('/api/onboarding/complete', { method: 'POST' });
        setPending(false);
        if (!response.ok) {
            const payload = (await response.json().catch(() => null)) as { error?: string } | null;
            setError(payload?.error ?? 'Could not continue. Try again.');
            return;
        }
        router.push('/');
        router.refresh();
    };

    return (
        <>
            <SignupFlowProgress step={3} />
            <div className="text-center">
                <h1 className="text-2xl font-extrabold text-black dark:text-white-light">You&apos;re ready to launch</h1>
                <p className="mt-3 text-base font-semibold text-black dark:text-white-light">Your 14-day free trial is active</p>
                <p className="mt-1 text-sm text-white-dark">
                    {workspaceSlug}.tevu.app
                </p>
                <div className="mt-6">
                    <AuthSubmit label="Enter Tevu Dashboard →" pendingLabel="Opening…" pending={pending} type="button" className="!mt-0" onClick={() => void enterDashboard()} />
                </div>
                {error ? (
                    <p role="alert" className="mt-3 text-sm font-semibold text-danger">
                        {error}
                    </p>
                ) : null}
                {tenantId ? (
                    <div className="mt-9 flex flex-col items-center gap-3 rounded-lg border border-[#e0e6ed] bg-[#f9fafb] px-4 py-4 sm:flex-row sm:justify-between dark:border-[#1b2e4b] dark:bg-[#121c2c]">
                        <div className="text-start">
                            <p className="font-bold text-black dark:text-white-light">Invite your team</p>
                            <p className="text-sm text-white-dark">Add dispatch, accounting, and drivers when you&apos;re ready.</p>
                        </div>
                        <button type="button" className="btn btn-outline-primary shrink-0 px-4" onClick={() => setInviteOpen(true)}>
                            Invite team member
                        </button>
                    </div>
                ) : null}
            </div>
            {tenantId ? <InviteTeamModal open={inviteOpen} tenantId={tenantId} onClose={() => setInviteOpen(false)} /> : null}
        </>
    );
};

export default LaunchOnboardingPanel;