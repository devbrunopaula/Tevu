'use server';

import { logActivity } from '@/lib/activity/log';
import { adminRequestMeta } from '@/lib/admin/request-meta';
import { requirePlatformPermission, requirePlatformStaff } from '@/lib/admin/session';
import { isPlatformStaffRole, type PlatformStaffRole } from '@/lib/admin/permissions';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { isStripeTestKey } from '@/lib/stripe/server';
import { revalidatePath } from 'next/cache';

export type AdminActionResult = { ok: true; message?: string; id?: string } | { ok: false; error: string };

function fail(error: unknown, fallback: string): AdminActionResult {
    const message = error instanceof Error ? error.message : fallback;
    if (message === 'forbidden') {
        return { ok: false, error: 'You do not have permission to do that.' };
    }
    return { ok: false, error: fallback };
}

function refresh(tenantId?: string) {
    revalidatePath('/admin');
    revalidatePath('/admin/accounts');
    revalidatePath('/admin/audit');
    revalidatePath('/admin/errors');
    revalidatePath('/admin/team');
    if (tenantId) {
        revalidatePath(`/admin/accounts/${tenantId}`);
    }
}

export async function deactivateAccountAction(formData: FormData): Promise<AdminActionResult> {
    try {
        await requirePlatformPermission('accounts.deactivate');
        const tenantId = String(formData.get('tenantId') ?? '');
        const reason = String(formData.get('reason') ?? '');
        const note = String(formData.get('note') ?? '');
        const meta = adminRequestMeta();
        const supabase = createClient();
        const { error } = await supabase.rpc('admin_deactivate_account', {
            p_tenant_id: tenantId,
            p_reason: reason,
            p_note: note,
            p_ip: meta.ip,
            p_user_agent: meta.userAgent,
            p_request_id: meta.requestId,
        });
        if (error) {
            return { ok: false, error: 'Could not deactivate this account.' };
        }
        refresh(tenantId);
        return { ok: true, message: 'Account deactivated.' };
    } catch (error) {
        return fail(error, 'Could not deactivate this account.');
    }
}

export async function reactivateAccountAction(formData: FormData): Promise<AdminActionResult> {
    try {
        await requirePlatformPermission('accounts.reactivate');
        const tenantId = String(formData.get('tenantId') ?? '');
        const meta = adminRequestMeta();
        const supabase = createClient();
        const { error } = await supabase.rpc('admin_reactivate_account', {
            p_tenant_id: tenantId,
            p_ip: meta.ip,
            p_user_agent: meta.userAgent,
            p_request_id: meta.requestId,
        });
        if (error) {
            return { ok: false, error: 'Could not reactivate this account.' };
        }
        refresh(tenantId);
        return { ok: true, message: 'Account reactivated.' };
    } catch (error) {
        return fail(error, 'Could not reactivate this account.');
    }
}

export async function extendTrialAction(formData: FormData): Promise<AdminActionResult> {
    try {
        await requirePlatformPermission('accounts.extend_trial');
        const tenantId = String(formData.get('tenantId') ?? '');
        const days = Number(formData.get('days') ?? 0);
        const meta = adminRequestMeta();
        const supabase = createClient();
        const { error } = await supabase.rpc('admin_extend_trial', {
            p_tenant_id: tenantId,
            p_days: days,
            p_ip: meta.ip,
            p_user_agent: meta.userAgent,
            p_request_id: meta.requestId,
        });
        if (error) {
            return { ok: false, error: 'Could not extend the trial.' };
        }
        refresh(tenantId);
        return { ok: true, message: 'Trial extended.' };
    } catch (error) {
        return fail(error, 'Could not extend the trial.');
    }
}

export async function changePlanAction(formData: FormData): Promise<AdminActionResult> {
    try {
        const staff = await requirePlatformPermission('accounts.change_plan');
        const tenantId = String(formData.get('tenantId') ?? '');
        const plan = String(formData.get('plan') ?? '');
        const meta = adminRequestMeta();
        const supabase = createClient();
        const { error } = await supabase.rpc('admin_change_plan', {
            p_tenant_id: tenantId,
            p_plan: plan,
            p_ip: meta.ip,
            p_user_agent: meta.userAgent,
            p_request_id: meta.requestId,
        });
        if (error) {
            return { ok: false, error: 'Could not change the plan.' };
        }

        let stripeNote = 'Plan updated in Tevu. No Stripe subscription was on file, so billing was not changed.';
        try {
            const service = createServiceRoleClient();
            const billing = await service.from('tenants').select('stripe_subscription_id').eq('id', tenantId).maybeSingle();
            const subscriptionId = (billing.data as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id;
            const secret = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
            if (subscriptionId && secret && isStripeTestKey(secret) && process.env.STRIPE_ALLOW_LIVE_MODE !== 'true') {
                const Stripe = (await import('stripe')).default;
                const stripe = new Stripe(secret);
                const priceEnv = plan === 'fleet' ? process.env.STRIPE_PRICE_FLEET : plan === 'enterprise' ? process.env.STRIPE_PRICE_ENTERPRISE : process.env.STRIPE_PRICE_SOLO;
                if (priceEnv) {
                    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
                    const itemId = subscription.items.data[0]?.id;
                    if (itemId) {
                        await stripe.subscriptions.update(subscriptionId, { items: [{ id: itemId, price: priceEnv }] });
                        stripeNote = 'Plan updated and the Stripe test subscription was changed.';
                    }
                }
            } else if (subscriptionId && secret && !isStripeTestKey(secret)) {
                stripeNote = 'Plan updated in Tevu. Live Stripe changes are blocked in this environment.';
            }
        } catch {
            stripeNote = 'Plan updated in Tevu. The Stripe test subscription could not be changed.';
        }

        await logActivity({
            tenantId,
            visibility: 'platform_only',
            area: 'billing',
            action: 'account.plan_change_billing',
            summary: stripeNote,
            entityType: 'tenant',
            entityId: tenantId,
        });
        refresh(tenantId);
        return { ok: true, message: stripeNote };
    } catch (error) {
        return fail(error, 'Could not change the plan.');
    }
}

export async function addNoteAction(formData: FormData): Promise<AdminActionResult> {
    try {
        await requirePlatformPermission('accounts.notes');
        const tenantId = String(formData.get('tenantId') ?? '');
        const body = String(formData.get('body') ?? '');
        const meta = adminRequestMeta();
        const supabase = createClient();
        const { error } = await supabase.rpc('admin_add_note', {
            p_tenant_id: tenantId,
            p_body: body,
            p_ip: meta.ip,
            p_user_agent: meta.userAgent,
            p_request_id: meta.requestId,
        });
        if (error) {
            return { ok: false, error: 'Could not save the note.' };
        }
        refresh(tenantId);
        return { ok: true, message: 'Note saved.' };
    } catch (error) {
        return fail(error, 'Could not save the note.');
    }
}

export async function createAccountAction(formData: FormData): Promise<AdminActionResult> {
    try {
        const staff = await requirePlatformPermission('accounts.create');
        const name = String(formData.get('name') ?? '').trim();
        const slug = String(formData.get('slug') ?? '').trim().toLowerCase();
        const plan = String(formData.get('plan') ?? 'solo');
        const mode = String(formData.get('mode') ?? 'leased_on');
        const ownerEmail = String(formData.get('ownerEmail') ?? '').trim().toLowerCase();
        const ownerName = String(formData.get('ownerName') ?? '').trim();
        const trialDays = Number(formData.get('trialDays') ?? 14);
        const meta = adminRequestMeta();
        const supabase = createClient();
        const { data, error } = await supabase.rpc('admin_create_account', {
            p_name: name,
            p_slug: slug,
            p_plan_tier: plan,
            p_operating_mode: mode,
            p_owner_email: ownerEmail,
            p_owner_name: ownerName,
            p_trial_days: trialDays,
            p_ip: meta.ip,
            p_user_agent: meta.userAgent,
            p_request_id: meta.requestId,
        });
        if (error || typeof data !== 'string') {
            return { ok: false, error: 'Could not create the account.' };
        }

        if (ownerEmail) {
            try {
                const service = createServiceRoleClient();
                await service.auth.admin.inviteUserByEmail(ownerEmail, {
                    data: { full_name: ownerName, invited_tenant_id: data },
                });
            } catch {
                await logActivity({
                    tenantId: data,
                    visibility: 'platform_only',
                    action: 'account.owner_invite_pending',
                    summary: 'Owner invite recorded. Email delivery needs the service role.',
                    entityType: 'tenant',
                    entityId: data,
                });
            }
        }

        const stripeChoice = String(formData.get('startStripe') ?? '');
        let message = 'Account created.';
        if (stripeChoice === 'trial' || stripeChoice === 'paid') {
            const { startTenantSubscription } = await import('@/lib/billing/admin');
            const started = await startTenantSubscription({
                tenantId: data,
                name,
                email: ownerEmail || null,
                plan: plan === 'fleet' || plan === 'enterprise' ? plan : 'solo',
                trialDays: Number.isFinite(trialDays) ? trialDays : 14,
                paid: stripeChoice === 'paid',
            });
            message = `Account created. ${started.message}`;
        }

        refresh(data);
        return { ok: true, message, id: data };
    } catch (error) {
        return fail(error, 'Could not create the account.');
    }
}

export async function resendOwnerInviteAction(formData: FormData): Promise<AdminActionResult> {
    try {
        const staff = await requirePlatformPermission('accounts.resend_invite');
        const tenantId = String(formData.get('tenantId') ?? '');
        const email = String(formData.get('email') ?? '').trim().toLowerCase();
        if (!email) {
            return { ok: false, error: 'No owner email is on file.' };
        }
        try {
            const service = createServiceRoleClient();
            await service.auth.admin.inviteUserByEmail(email);
        } catch {
            return { ok: false, error: 'Could not resend the owner invite.' };
        }
        await logActivity({
            tenantId,
            visibility: 'tenant',
            action: 'account.owner_invite_resent',
            summary: 'Tevu Support resent the owner invite',
            entityType: 'tenant',
            entityId: tenantId,
        });
        refresh(tenantId);
        return { ok: true, message: 'Owner invite resent.' };
    } catch (error) {
        return fail(error, 'Could not resend the owner invite.');
    }
}

export async function inviteStaffAction(formData: FormData): Promise<AdminActionResult> {
    try {
        const staff = await requirePlatformPermission('staff.manage');
        const email = String(formData.get('email') ?? '').trim().toLowerCase();
        const role = String(formData.get('role') ?? '');
        if (!email.includes('@') || !isPlatformStaffRole(role)) {
            return { ok: false, error: 'Enter a valid email and role.' };
        }
        const service = createServiceRoleClient();
        const invited = await service.auth.admin.inviteUserByEmail(email);
        const userId = invited.data.user?.id;
        if (userId) {
            await service.from('platform_staff').upsert({ user_id: userId, role, status: 'active', invited_by: staff.userId });
        } else {
            await service.from('platform_staff_invites').insert({ email, role, invited_by: staff.userId, status: 'pending' });
        }
        await logActivity({
            visibility: 'platform_only',
            area: 'staff',
            action: 'staff.invited',
            summary: 'Invited a staff member',
            target: email,
            after: { role },
        });
        refresh();
        return { ok: true, message: 'Staff invite sent.' };
    } catch (error) {
        return fail(error, 'Could not invite that staff member.');
    }
}

export async function updateStaffAction(formData: FormData): Promise<AdminActionResult> {
    try {
        await requirePlatformPermission('staff.manage');
        const userId = String(formData.get('userId') ?? '');
        const roleRaw = String(formData.get('role') ?? '');
        const status = String(formData.get('status') ?? '');
        const role = isPlatformStaffRole(roleRaw) ? (roleRaw as PlatformStaffRole) : null;
        const meta = adminRequestMeta();
        const supabase = createClient();
        const { error } = await supabase.rpc('admin_update_staff', {
            p_user_id: userId,
            p_role: role,
            p_status: status || null,
            p_ip: meta.ip,
            p_user_agent: meta.userAgent,
            p_request_id: meta.requestId,
        });
        if (error) {
            return { ok: false, error: 'Could not update that staff member.' };
        }
        refresh();
        return { ok: true, message: 'Staff member updated.' };
    } catch (error) {
        return fail(error, 'Could not update that staff member.');
    }
}

export async function setErrorGroupStatusAction(formData: FormData): Promise<AdminActionResult> {
    try {
        await requirePlatformPermission('errors.resolve');
        const fingerprint = String(formData.get('fingerprint') ?? '');
        const status = String(formData.get('status') ?? '');
        const note = String(formData.get('note') ?? '');
        const meta = adminRequestMeta();
        const supabase = createClient();
        const { error } = await supabase.rpc('admin_set_error_group_status', {
            p_fingerprint: fingerprint,
            p_status: status,
            p_note: note,
            p_ip: meta.ip,
            p_user_agent: meta.userAgent,
            p_request_id: meta.requestId,
        });
        if (error) {
            return { ok: false, error: 'Could not update the error group.' };
        }
        refresh();
        return { ok: true, message: 'Error group updated.' };
    } catch (error) {
        return fail(error, 'Could not update the error group.');
    }
}

export async function searchAdminAction(query: string) {
    await requirePlatformStaff();
    const supabase = createClient();
    const { data } = await supabase.rpc('admin_search', { p_query: query });
    return data ?? { accounts: [], errors: [] };
}
