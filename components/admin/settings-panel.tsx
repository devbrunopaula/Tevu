'use client';

import { reviewSignupAction, savePlatformSettingsAction } from '@/lib/admin/platform-actions';
import type { PlatformSettings } from '@/lib/admin/platform';
import { toast } from '@/lib/ui/toast';
import { FormEvent } from 'react';

export default function SettingsPanel({
    settings,
    pending,
    canEdit,
}: {
    settings: PlatformSettings;
    pending: Array<{ id: string; name: string; created_at: string; signup_source: string }>;
    canEdit: boolean;
}) {
    async function onSave(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const result = await savePlatformSettingsAction(new FormData(event.currentTarget));
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
    }

    async function review(tenantId: string, decision: 'approve' | 'reject') {
        const data = new FormData();
        data.set('tenantId', tenantId);
        data.set('decision', decision);
        const result = await reviewSignupAction(data);
        if (result.ok) toast.success(result.message);
        else toast.error(result.error);
    }

    return (
        <div className="space-y-[10px]">
            <div>
                <h1 className="text-2xl font-bold">Platform Settings</h1>
                <p className="text-sm text-white-dark">Signup approval, admin notifications, trials, and dunning.</p>
            </div>
            <form onSubmit={onSave} className="grid gap-[10px] lg:grid-cols-2">
                <div className="panel space-y-3">
                    <h2 className="font-semibold">New signup approval</h2>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="signupApproval" defaultChecked={settings.signup_approval_required} disabled={!canEdit} />
                        Require approval for new signups
                    </label>
                    <p className="text-sm text-white-dark">Off by default. When on, a self-serve signup stays pending and cannot use Tevu until approved.</p>
                    <h2 className="font-semibold">Trial defaults</h2>
                    <label className="text-sm">
                        Default trial length
                        <input name="trialDays" type="number" defaultValue={settings.default_trial_days} className="form-input mt-1" disabled={!canEdit} />
                    </label>
                    <label className="text-sm">
                        When trial ends without a card
                        <select name="trialEnd" className="form-select mt-1" defaultValue={settings.trial_end_behavior} disabled={!canEdit}>
                            <option value="read_only">Read-only + upgrade banner</option>
                        </select>
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="allowExtend" defaultChecked={settings.allow_extend_trial} disabled={!canEdit} />
                        Allow admin to extend trials from the account page
                    </label>
                    <h2 className="font-semibold">Support access</h2>
                    <p className="text-sm">View-as session length: {settings.view_as_minutes} minutes</p>
                    <p className="text-sm">Mode: Read-only</p>
                    {canEdit ? (
                        <button type="submit" className="btn btn-primary">
                            Save settings
                        </button>
                    ) : (
                        <p className="text-sm text-white-dark">Only the owner can change platform settings.</p>
                    )}
                </div>
                <div className="panel space-y-2">
                    <h2 className="font-semibold">Pending approval queue</h2>
                    {pending.length === 0 ? <p className="text-sm text-white-dark">No signups are waiting.</p> : null}
                    {pending.map((account) => (
                        <div key={account.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e0e6ed] py-2">
                            <div>
                                <p className="font-semibold">{account.name}</p>
                                <p className="text-xs text-white-dark">{account.signup_source === 'self_serve' ? 'Self-serve' : 'Admin invite'}</p>
                            </div>
                            <div className="flex gap-2">
                                <button type="button" className="btn btn-success" onClick={() => void review(account.id, 'approve')}>
                                    Approve
                                </button>
                                <button type="button" className="btn btn-outline-danger" onClick={() => void review(account.id, 'reject')}>
                                    Reject
                                </button>
                            </div>
                        </div>
                    ))}
                    <p className="text-sm text-white-dark">Admin notifications stay in the app. No external email is sent.</p>
                </div>
            </form>
        </div>
    );
}
