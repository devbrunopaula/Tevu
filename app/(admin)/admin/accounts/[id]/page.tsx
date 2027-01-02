import AccountDetail from '@/components/admin/account-detail';
import { listTenantInvoices, loadTenantBilling } from '@/lib/billing/admin';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { fetchActivity, fetchAdminAccount, fetchAdminAccountUsers, fetchErrorRows, fetchNotes } from '@/lib/admin/queries';
import { requirePlatformStaff } from '@/lib/admin/session';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Account' };
export const dynamic = 'force-dynamic';

export default async function AccountDetailPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; user?: string } }) {
    const staff = await requirePlatformStaff();
    const account = await fetchAdminAccount(params.id);
    if (!account) {
        notFound();
    }
    const [users, activity, notes, errors, billing, invoiceResult, tenantTimeZone] = await Promise.all([
        fetchAdminAccountUsers(params.id),
        fetchActivity({ tenantId: params.id }),
        fetchNotes(params.id),
        fetchErrorRows({ tenantId: params.id }),
        loadTenantBilling(params.id),
        listTenantInvoices(params.id),
        createServiceRoleClient().from('tenants').select('timezone').eq('id', params.id).maybeSingle(),
    ]);
    const timeZone = typeof tenantTimeZone.data?.timezone === 'string' && tenantTimeZone.data.timezone ? tenantTimeZone.data.timezone : 'America/New_York';
    return (
        <AccountDetail
            account={account}
            users={users}
            activity={activity}
            notes={notes}
            errors={errors}
            role={staff.role}
            initialTab={searchParams.tab}
            userFilter={searchParams.user}
            invoices={invoiceResult.invoices}
            invoiceError={invoiceResult.error}
            cardBrand={typeof billing?.default_payment_method_brand === 'string' ? billing.default_payment_method_brand : null}
            cardLast4={typeof billing?.default_payment_method_last4 === 'string' ? billing.default_payment_method_last4 : null}
            cancelAtPeriodEnd={Boolean(billing?.cancel_at_period_end ?? account.cancel_at_period_end)}
            tenantTimeZone={timeZone}
        />
    );
}
