import RoleBadge from '@/components/auth/role-badge';
import { SettingsBreadcrumb } from '@/components/settings/settings-breadcrumb';
import EnterpriseWorkspacesCard from '@/components/settings/enterprise-workspaces-card';
import SettingsTeamInviteLauncher from '@/components/settings/settings-team-invite-launcher';
import { requireAccess } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Account & Team Settings',
};

const SettingsPage = async () => {
    const access = await requireAccess('/settings');
    const supabase = createClient();
    const workspaces: Array<{ id: string; name: string; slug: string; planTier: string }> = [];
    let enterprise = false;
    if (access.tenant) {
        const { data: tenantRow } = await supabase.from('tenants').select('plan_tier').eq('id', access.tenant.id).maybeSingle();
        enterprise = (tenantRow as { plan_tier?: string } | null)?.plan_tier === 'enterprise';
    }
    if (access.role === 'tenant_owner') {
        const { data: memberships } = await supabase
            .from('tenant_memberships')
            .select('tenant_id')
            .eq('user_id', access.user.id)
            .eq('status', 'active')
            .eq('role', 'tenant_owner');
        const ids = ((memberships as Array<{ tenant_id: string }> | null) ?? []).map((row) => row.tenant_id);
        if (ids.length > 0) {
            const { data: tenants } = await supabase.from('tenants').select('id, name, slug, plan_tier').in('id', ids);
            for (const row of (tenants as Array<{ id: string; name: string; slug: string; plan_tier: string }> | null) ?? []) {
                workspaces.push({ id: row.id, name: row.name, slug: row.slug, planTier: row.plan_tier });
            }
        }
    }

    return (
        <div className="space-y-6">
            <SettingsBreadcrumb current="account" />
            <div>
                <p className="text-sm font-semibold uppercase tracking-wide text-primary">Workspace</p>
                <h1 className="text-2xl font-bold text-black dark:text-white-light">Account & Team Settings</h1>
                <p className="mt-1 text-white-dark">Manage your account, team invites, and company workspaces.</p>
                <Link href="/settings/api" className="mt-3 inline-flex text-sm font-semibold text-primary">
                    API Keys
                </Link>
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="panel">
                    <h2 className="text-lg font-semibold">Account</h2>
                    <p className="mt-3 text-sm font-semibold text-black dark:text-white-light">{access.account.name}</p>
                    <p className="mt-1 text-sm text-white-dark">{access.account.email}</p>
                    <div className="mt-3">
                        <RoleBadge label={access.account.roleLabel} />
                    </div>
                </div>
                <div className="panel">
                    <h2 className="text-lg font-semibold">Team</h2>
                    <p className="mt-2 text-white-dark">Invite dispatchers, accounting, admins, and drivers to this workspace.</p>
                </div>
            </div>
            {access.tenant && access.role === 'tenant_owner' ? <SettingsTeamInviteLauncher tenantId={access.tenant.id} /> : null}
            {access.role === 'tenant_owner' ? <EnterpriseWorkspacesCard workspaces={workspaces} canCreateMore={enterprise} /> : null}
        </div>
    );
};

export default SettingsPage;