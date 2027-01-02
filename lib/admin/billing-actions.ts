'use server';

import {
    cancelTenantSubscription,
    changeTenantPlan,
    createSetupIntent,
    creditTenant,
    extendTenantTrial,
    previewPlanChange,
    reactivateTenantSubscription,
    refundTenantInvoice,
    removePaymentMethod,
    saveDefaultPaymentMethod,
    startTenantSubscription,
    stripeBillingReadError,
    type AdminPlan,
} from '@/lib/billing/admin';
import { requirePlatformPermission } from '@/lib/admin/session';
import { revalidatePath } from 'next/cache';

export type BillingActionResult = { ok: true; message: string; clientSecret?: string; amountDueCents?: number } | { ok: false; error: string };

function isPlan(value: string): value is AdminPlan {
    return value === 'solo' || value === 'fleet' || value === 'enterprise';
}

async function requireBillingPlanChange() {
    try {
        await requirePlatformPermission('billing.edit');
    } catch {
        await requirePlatformPermission('accounts.change_plan');
    }
}

function refresh(tenantId: string) {
    revalidatePath(`/admin/accounts/${tenantId}`);
    revalidatePath('/admin/billing');
    revalidatePath('/admin/plans');
}

export async function previewPlanAction(tenantId: string, plan: string): Promise<BillingActionResult> {
    try {
        await requireBillingPlanChange();
        if (!isPlan(plan)) {
            return { ok: false, error: 'Choose a plan.' };
        }
        const preview = await previewPlanChange(tenantId, plan);
        return { ok: true, message: preview.note, amountDueCents: preview.amountDueCents };
    } catch (error) {
        const stripeError = stripeBillingReadError(error);
        if (stripeError.startsWith('The Stripe test key')) {
            return { ok: false, error: stripeError };
        }
        return { ok: false, error: 'Could not preview the plan change.' };
    }
}

export async function changePlanBillingAction(formData: FormData): Promise<BillingActionResult> {
    try {
        await requireBillingPlanChange();
        const tenantId = String(formData.get('tenantId') ?? '');
        const plan = String(formData.get('plan') ?? '');
        if (!isPlan(plan)) {
            return { ok: false, error: 'Choose a plan.' };
        }
        await changeTenantPlan(tenantId, plan);
        refresh(tenantId);
        return { ok: true, message: 'Plan changed.' };
    } catch {
        return { ok: false, error: 'Could not change the plan.' };
    }
}

export async function extendTrialBillingAction(formData: FormData): Promise<BillingActionResult> {
    try {
        await requirePlatformPermission('accounts.extend_trial');
        const tenantId = String(formData.get('tenantId') ?? '');
        const days = Number(formData.get('days') ?? 0);
        if (!Number.isFinite(days) || days < 1 || days > 90) {
            return { ok: false, error: 'Enter between 1 and 90 days.' };
        }
        await extendTenantTrial(tenantId, days);
        refresh(tenantId);
        return { ok: true, message: 'Trial extended.' };
    } catch {
        return { ok: false, error: 'Could not extend the trial.' };
    }
}

export async function cancelSubscriptionAction(formData: FormData): Promise<BillingActionResult> {
    try {
        await requirePlatformPermission('billing.edit');
        const tenantId = String(formData.get('tenantId') ?? '');
        const reason = String(formData.get('reason') ?? '').trim();
        const immediately = String(formData.get('immediately') ?? '') === 'yes';
        if (!reason) {
            return { ok: false, error: 'A reason is required.' };
        }
        await cancelTenantSubscription(tenantId, immediately, reason);
        refresh(tenantId);
        return { ok: true, message: immediately ? 'Subscription canceled.' : 'Subscription will cancel at period end.' };
    } catch {
        return { ok: false, error: 'Could not cancel the subscription.' };
    }
}

export async function reactivateSubscriptionAction(formData: FormData): Promise<BillingActionResult> {
    try {
        await requirePlatformPermission('billing.edit');
        const tenantId = String(formData.get('tenantId') ?? '');
        await reactivateTenantSubscription(tenantId);
        refresh(tenantId);
        return { ok: true, message: 'Subscription reactivated.' };
    } catch {
        return { ok: false, error: 'Could not reactivate the subscription.' };
    }
}

export async function refundInvoiceAction(formData: FormData): Promise<BillingActionResult> {
    try {
        await requirePlatformPermission('billing.refund');
        const tenantId = String(formData.get('tenantId') ?? '');
        const invoiceId = String(formData.get('invoiceId') ?? '');
        const reason = String(formData.get('reason') ?? '').trim();
        const amount = String(formData.get('amount') ?? '').trim();
        if (!reason) {
            return { ok: false, error: 'A reason is required.' };
        }
        await refundTenantInvoice(tenantId, invoiceId, amount ? Math.round(Number(amount) * 100) : null, reason);
        refresh(tenantId);
        return { ok: true, message: 'Refund issued.' };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Could not issue the refund.' };
    }
}

export async function creditAccountAction(formData: FormData): Promise<BillingActionResult> {
    try {
        await requirePlatformPermission('billing.refund');
        const tenantId = String(formData.get('tenantId') ?? '');
        const reason = String(formData.get('reason') ?? '').trim();
        const amount = Number(formData.get('amount') ?? 0);
        if (!reason || !Number.isFinite(amount) || amount <= 0) {
            return { ok: false, error: 'Enter a credit amount and a reason.' };
        }
        await creditTenant(tenantId, Math.round(amount * 100), reason);
        refresh(tenantId);
        return { ok: true, message: 'Account credit issued.' };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Could not issue the credit.' };
    }
}

export async function setupPaymentAction(tenantId: string): Promise<BillingActionResult> {
    try {
        await requirePlatformPermission('billing.edit');
        const clientSecret = await createSetupIntent(tenantId);
        if (!clientSecret) {
            return { ok: false, error: 'Could not start card setup.' };
        }
        return { ok: true, message: 'Card setup started.', clientSecret };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Could not start card setup.' };
    }
}

export async function savePaymentMethodAction(tenantId: string, paymentMethodId: string): Promise<BillingActionResult> {
    try {
        await requirePlatformPermission('billing.edit');
        await saveDefaultPaymentMethod(tenantId, paymentMethodId);
        refresh(tenantId);
        return { ok: true, message: 'Payment method saved.' };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Could not save the payment method.' };
    }
}

export async function removePaymentMethodAction(formData: FormData): Promise<BillingActionResult> {
    try {
        await requirePlatformPermission('billing.edit');
        const tenantId = String(formData.get('tenantId') ?? '');
        await removePaymentMethod(tenantId);
        refresh(tenantId);
        return { ok: true, message: 'Payment method removed.' };
    } catch {
        return { ok: false, error: 'Could not remove the payment method.' };
    }
}

export async function startAccountBillingAction(tenantId: string, name: string, email: string, plan: string, trialDays: number, paid: boolean) {
    if (!isPlan(plan)) {
        return;
    }
    await startTenantSubscription({ tenantId, name, email, plan, trialDays, paid });
}
