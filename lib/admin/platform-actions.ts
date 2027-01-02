'use server';

import { adminStripe } from '@/lib/billing/admin';
import { requirePlatformPermission } from '@/lib/admin/session';
import { logActivity } from '@/lib/activity/log';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { revalidatePath } from 'next/cache';

export type PlatformActionResult = { ok: true; message: string } | { ok: false; error: string };

function refresh() {
    revalidatePath('/admin/plans');
    revalidatePath('/admin/settings');
    revalidatePath('/admin/notifications');
    revalidatePath('/admin/accounts');
    revalidatePath('/admin/billing');
}

export async function savePlanAction(formData: FormData): Promise<PlatformActionResult> {
    try {
        await requirePlatformPermission('settings.manage');
        const plan = String(formData.get('plan') ?? '');
        if (plan !== 'solo' && plan !== 'fleet' && plan !== 'enterprise') {
            return { ok: false, error: 'Choose a plan.' };
        }
        const monthly = Math.round(Number(formData.get('monthly') ?? 0) * 100);
        const yearlyRaw = String(formData.get('yearly') ?? '').trim();
        const trialDays = Number(formData.get('trialDays') ?? 14);
        const trucks = String(formData.get('trucks') ?? '').trim();
        const users = String(formData.get('users') ?? '').trim();
        if (!Number.isFinite(monthly) || monthly < 0 || !Number.isFinite(trialDays) || trialDays < 0) {
            return { ok: false, error: 'Enter a valid price and trial length.' };
        }
        const service = createServiceRoleClient();
        const { error } = await service
            .from('platform_plans')
            .update({
                monthly_cents: monthly,
                yearly_cents: yearlyRaw ? Math.round(Number(yearlyRaw) * 100) : null,
                trial_days: trialDays,
                truck_limit: trucks ? Number(trucks) : null,
                user_limit: users ? Number(users) : null,
                updated_at: new Date().toISOString(),
            })
            .eq('plan', plan);
        if (error) {
            return { ok: false, error: 'Could not save the plan.' };
        }
        const stripe = adminStripe();
        if (stripe) {
            const price = await stripe.prices.create({
                currency: 'usd',
                unit_amount: monthly,
                recurring: { interval: 'month' },
                product_data: { name: `Tevu ${plan}` },
            });
            await service.from('platform_plans').update({ stripe_price_id: price.id }).eq('plan', plan);
        }
        await logActivity({
            visibility: 'platform_only',
            action: 'plan.updated',
            summary: `Updated the ${plan} plan.`,
            entityType: 'plan',
            entityId: plan,
        });
        refresh();
        return { ok: true, message: stripe ? 'Plan saved and synced to Stripe test mode.' : 'Plan saved. Stripe test mode is not configured, so the price was not synced.' };
    } catch {
        return { ok: false, error: 'Only the owner can edit plans.' };
    }
}

export async function saveCouponAction(formData: FormData): Promise<PlatformActionResult> {
    try {
        await requirePlatformPermission('settings.manage');
        const code = String(formData.get('code') ?? '').trim().toUpperCase();
        const percent = Number(formData.get('percent') ?? 0);
        const duration = String(formData.get('duration') ?? 'once');
        if (!code || !Number.isFinite(percent) || percent <= 0 || percent > 100) {
            return { ok: false, error: 'Enter a coupon code and a percent from 1 to 100.' };
        }
        const stripe = adminStripe();
        let stripeId: string | null = null;
        if (stripe) {
            const coupon = await stripe.coupons.create({
                percent_off: percent,
                duration: duration === 'forever' ? 'forever' : duration === 'repeating' ? 'repeating' : 'once',
                duration_in_months: duration === 'repeating' ? 3 : undefined,
                name: code,
            });
            stripeId = coupon.id;
        }
        const service = createServiceRoleClient();
        const { error } = await service.from('platform_coupons').upsert({
            code,
            discount_label: `${percent}% off`,
            duration_label: duration === 'forever' ? 'Forever' : duration === 'repeating' ? '3 months' : 'Once',
            stripe_coupon_id: stripeId,
            active: true,
        });
        if (error) {
            return { ok: false, error: 'Could not save the coupon.' };
        }
        await logActivity({ visibility: 'platform_only', action: 'coupon.created', summary: `Created coupon ${code}.`, entityType: 'coupon', entityId: code });
        refresh();
        return { ok: true, message: 'Coupon saved.' };
    } catch {
        return { ok: false, error: 'Only the owner can create coupons.' };
    }
}

export async function savePlatformSettingsAction(formData: FormData): Promise<PlatformActionResult> {
    try {
        await requirePlatformPermission('settings.manage');
        const service = createServiceRoleClient();
        const { error } = await service
            .from('platform_settings')
            .update({
                signup_approval_required: String(formData.get('signupApproval') ?? '') === 'on',
                trial_end_behavior: String(formData.get('trialEnd') ?? 'read_only') === 'read_only' ? 'read_only' : 'read_only',
                default_trial_days: Number(formData.get('trialDays') ?? 14),
                view_as_minutes: 30,
                allow_extend_trial: String(formData.get('allowExtend') ?? '') === 'on',
                updated_at: new Date().toISOString(),
            })
            .eq('id', true);
        if (error) {
            return { ok: false, error: 'Could not save platform settings.' };
        }
        await logActivity({ visibility: 'platform_only', action: 'settings.updated', summary: 'Updated platform settings.', entityType: 'settings', entityId: 'platform' });
        refresh();
        return { ok: true, message: 'Platform settings saved.' };
    } catch {
        return { ok: false, error: 'Only the owner can change platform settings.' };
    }
}

export async function reviewSignupAction(formData: FormData): Promise<PlatformActionResult> {
    try {
        await requirePlatformPermission('accounts.create');
        const tenantId = String(formData.get('tenantId') ?? '');
        const decision = String(formData.get('decision') ?? '');
        const service = createServiceRoleClient();
        if (decision === 'approve') {
            await service.from('tenants').update({ status: 'trialing' }).eq('id', tenantId).eq('status', 'pending');
        } else if (decision === 'reject') {
            await service.from('tenants').update({ status: 'deactivated', deactivation_reason: 'other', deactivation_note: 'Signup rejected' }).eq('id', tenantId).eq('status', 'pending');
        } else {
            return { ok: false, error: 'Choose approve or reject.' };
        }
        await logActivity({
            tenantId,
            visibility: 'platform_only',
            action: decision === 'approve' ? 'signup.approved' : 'signup.rejected',
            summary: decision === 'approve' ? 'Approved the signup.' : 'Rejected the signup.',
            entityType: 'tenant',
            entityId: tenantId,
        });
        refresh();
        return { ok: true, message: decision === 'approve' ? 'Signup approved.' : 'Signup rejected.' };
    } catch {
        return { ok: false, error: 'Could not review the signup.' };
    }
}

export async function markNotificationsReadAction(): Promise<PlatformActionResult> {
    try {
        await requirePlatformPermission('accounts.view');
        const service = createServiceRoleClient();
        await service.from('admin_notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
        refresh();
        return { ok: true, message: 'Notifications marked read.' };
    } catch {
        return { ok: false, error: 'Could not update notifications.' };
    }
}

export async function retryInvoiceAction(formData: FormData): Promise<PlatformActionResult> {
    try {
        await requirePlatformPermission('billing.edit');
        const invoiceId = String(formData.get('invoiceId') ?? '');
        const stripe = adminStripe();
        if (!stripe) {
            return { ok: false, error: 'Stripe test mode is not configured.' };
        }
        await stripe.invoices.pay(invoiceId);
        refresh();
        return { ok: true, message: 'Payment retry sent to Stripe test mode.' };
    } catch {
        return { ok: false, error: 'Could not retry the payment.' };
    }
}
