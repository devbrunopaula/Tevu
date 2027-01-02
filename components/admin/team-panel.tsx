'use client';

import { inviteStaffAction, updateStaffAction } from '@/lib/admin/actions';
import { PERMISSION_MATRIX_ROWS, PLATFORM_STAFF_ROLES, platformHasPermission, staffRoleLabel, type PlatformStaffRole } from '@/lib/admin/permissions';
import { toast } from '@/lib/ui/toast';
import { FormEvent } from 'react';

export default function TeamPanel({
    staff,
    invites,
    role,
    currentUserId,
}: {
    staff: Array<{ user_id: string; role: string; status: string; email?: string | null; name?: string | null }>;
    invites: Array<{ id: string; email: string; role: string }>;
    role: PlatformStaffRole;
    currentUserId: string;
}) {
    const canManage = platformHasPermission(role, 'staff.manage');
    const visible = canManage ? staff : staff.filter((row) => row.user_id === currentUserId);

    async function onInvite(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const result = await inviteStaffAction(new FormData(event.currentTarget));
        if (result.ok) toast.success(result.message || 'Invited.');
        else toast.error(result.error);
    }

    async function onUpdate(userId: string, nextRole: string, status: string) {
        const data = new FormData();
        data.set('userId', userId);
        data.set('role', nextRole);
        data.set('status', status);
        const result = await updateStaffAction(data);
        if (result.ok) toast.success(result.message || 'Updated.');
        else toast.error(result.error);
    }

    return (
        <div className="space-y-[10px]">
            <h1 className="text-2xl font-bold">Admin Team</h1>
            {canManage ? (
                <form onSubmit={onInvite} className="panel flex flex-wrap gap-2">
                    <input name="email" type="email" required placeholder="Staff email" className="form-input max-w-xs" />
                    <select name="role" className="form-select w-auto" defaultValue="support">
                        {PLATFORM_STAFF_ROLES.map((item) => (
                            <option key={item} value={item}>
                                {staffRoleLabel(item)}
                            </option>
                        ))}
                    </select>
                    <button type="submit" className="btn btn-primary">
                        Invite staff
                    </button>
                </form>
            ) : (
                <p className="text-sm text-white-dark">Only the owner can invite or change staff. Your role is {staffRoleLabel(role)}.</p>
            )}
            <div className="panel overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">User</th>
                            <th>Role</th>
                            <th>Status</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        {visible.map((row) => (
                            <tr key={row.user_id} className="border-t border-[#e0e6ed]">
                                <td className="py-2">
                                    {row.name || row.email || row.user_id}
                                    {row.email ? <div className="text-xs text-white-dark">{row.email}</div> : null}
                                </td>
                                <td>{staffRoleLabel(row.role as PlatformStaffRole)}</td>
                                <td>{row.status}</td>
                                <td>
                                    {canManage ? (
                                        <div className="flex gap-2">
                                            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => void onUpdate(row.user_id, row.role, row.status === 'active' ? 'disabled' : 'active')}>
                                                {row.status === 'active' ? 'Disable' : 'Enable'}
                                            </button>
                                        </div>
                                    ) : null}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {invites.length > 0 ? (
                    <ul className="mt-3 text-sm">
                        {invites.map((invite) => (
                            <li key={invite.id}>
                                Pending invite: {invite.email} · {invite.role}
                            </li>
                        ))}
                    </ul>
                ) : null}
            </div>
            <div className="panel overflow-x-auto">
                <h2 className="mb-3 font-semibold">Permission matrix</h2>
                <table className="w-full text-sm">
                    <thead>
                        <tr>
                            <th className="py-2 text-left">Permission</th>
                            {PLATFORM_STAFF_ROLES.map((item) => (
                                <th key={item}>{staffRoleLabel(item)}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {PERMISSION_MATRIX_ROWS.map((row) => (
                            <tr key={row.permission} className="border-t border-[#e0e6ed]">
                                <td className="py-2">{row.label}</td>
                                {PLATFORM_STAFF_ROLES.map((item) => (
                                    <td key={item} className="text-center">
                                        {platformHasPermission(item, row.permission) ? 'Yes' : '—'}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
