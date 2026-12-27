'use client';

import { slugifyWorkspaceInput, workspaceSlugAvailabilityMessage } from '@/lib/onboarding/slug';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

type WorkspaceRow = { id: string; name: string; slug: string; planTier: string };

const EnterpriseWorkspacesCard = ({ workspaces, canCreateMore }: { workspaces: WorkspaceRow[]; canCreateMore: boolean }) => {
    const router = useRouter();
    const [name, setName] = useState('');
    const [slug, setSlug] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);

    const switchWorkspace = async (tenantId: string) => {
        setPending(true);
        const response = await fetch('/api/settings/workspaces', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: 'switch', tenantId }),
        });
        setPending(false);
        if (response.ok) {
            router.refresh();
        }
    };

    const createWorkspace = async () => {
        setError(null);
        if (workspaceSlugAvailabilityMessage(slug)) {
            setError('Choose an available workspace URL.');
            return;
        }
        setPending(true);
        const response = await fetch('/api/settings/workspaces', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: name.trim(), slug: slugifyWorkspaceInput(slug) }),
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setPending(false);
        if (!response.ok) {
            setError(payload?.error ?? 'Could not create workspace.');
            return;
        }
        setName('');
        setSlug('');
        router.refresh();
    };

    return (
        <div className="panel">
            <h2 className="text-lg font-semibold">Companies & workspaces</h2>
            <p className="mt-2 text-sm text-white-dark">Switch between company workspaces on your Enterprise plan.</p>
            <ul className="mt-4 space-y-2">
                {workspaces.map((workspace) => (
                    <li key={workspace.id} className="flex items-center justify-between rounded-md border border-[#ebedf2] px-3 py-2 dark:border-[#1b2e4b]">
                        <div>
                            <p className="font-semibold text-black dark:text-white-light">{workspace.name}</p>
                            <p className="text-xs text-white-dark">
                                {workspace.slug}.tevu.app · {workspace.planTier}
                            </p>
                        </div>
                        <button type="button" className="btn btn-outline-primary btn-sm" disabled={pending} onClick={() => void switchWorkspace(workspace.id)}>
                            Switch
                        </button>
                    </li>
                ))}
            </ul>
            {canCreateMore ? (
                <div className="mt-6 space-y-3 border-t border-[#ebedf2] pt-4 dark:border-[#1b2e4b]">
                    <p className="font-semibold text-black dark:text-white-light">Add another company</p>
                    <input className="form-input" placeholder="Company legal name" value={name} onChange={(event) => setName(event.target.value)} />
                    <input className="form-input" placeholder="workspace-url" value={slug} onChange={(event) => setSlug(slugifyWorkspaceInput(event.target.value))} />
                    {error ? (
                        <p className="text-sm font-semibold text-danger" role="alert">
                            {error}
                        </p>
                    ) : null}
                    <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void createWorkspace()}>
                        Create workspace
                    </button>
                </div>
            ) : (
                <p className="mt-4 rounded-md bg-primary/5 px-3 py-2 text-sm text-white-dark">Solo and Fleet plans include one workspace. Upgrade to Enterprise to add more companies.</p>
            )}
        </div>
    );
};

export default EnterpriseWorkspacesCard;