'use client';

import InviteTeamModal from '@/components/team/invite-team-modal';
import { useState } from 'react';

const SettingsTeamInviteLauncher = ({ tenantId }: { tenantId: string }) => {
    const [open, setOpen] = useState(false);
    return (
        <div className="panel flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
                <h2 className="text-lg font-semibold">Invite your team</h2>
                <p className="mt-1 text-sm text-white-dark">Send email invites or share a link with role-based access.</p>
            </div>
            <button type="button" className="btn btn-outline-primary" onClick={() => setOpen(true)}>
                Invite team member
            </button>
            <InviteTeamModal open={open} tenantId={tenantId} onClose={() => setOpen(false)} />
        </div>
    );
};

export default SettingsTeamInviteLauncher;