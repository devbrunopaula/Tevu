import { sendEmail } from '@/lib/email/send';
import {
    renderSetupReminderEmailHtml,
    renderSetupReminderEmailSubject,
    renderSetupReminderEmailText,
} from '@/lib/email/setup-reminder-template';
import { absoluteAppUrl } from '@/lib/email/app-origin';
import { humanizePendingItems, SETUP_CHECKLIST_ITEMS, type SetupChecklistItem } from '@/lib/onboarding/checklist';
import {
    daysSinceTenantCreated,
    nextDueEmailSequence,
    setupEmailDedupeKey,
} from '@/lib/setup-reminders/cadence';
import { createSetupReminderUnsubscribeToken } from '@/lib/setup-reminders/unsubscribe-token';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import type { SupabaseClient } from '@supabase/supabase-js';

export type SetupRemindersRunResult = {
    ok: true;
    day: string;
    inAppInserted: number;
    emailAttempted: number;
    emailSent: number;
    emailLogged: number;
    emailSkipped: number;
};

type RecipientRow = {
    user_id: string;
    tenant_id: string;
    pending_items: string[];
    tenant_created_at: string;
    email: string;
    setup_email_reminders: boolean;
};

async function loadEmailRecipients(admin: SupabaseClient, day: Date): Promise<RecipientRow[]> {
    const { data: checklistRows, error: checklistError } = await admin
        .from('setup_checklist')
        .select('tenant_id, item')
        .eq('status', 'pending');
    if (checklistError) {
        throw new Error(checklistError.message);
    }

    const pendingByTenant = new Map<string, SetupChecklistItem[]>();
    for (const row of checklistRows ?? []) {
        const tenantId = row.tenant_id as string;
        const item = row.item as string;
        if (!SETUP_CHECKLIST_ITEMS.includes(item as SetupChecklistItem)) {
            continue;
        }
        const list = pendingByTenant.get(tenantId) ?? [];
        list.push(item as SetupChecklistItem);
        pendingByTenant.set(tenantId, list);
    }

    if (pendingByTenant.size === 0) {
        return [];
    }

    const tenantIds = Array.from(pendingByTenant.keys());
    const { data: memberships, error: membershipError } = await admin
        .from('tenant_memberships')
        .select('tenant_id, user_id')
        .in('tenant_id', tenantIds)
        .eq('status', 'active')
        .eq('role', 'tenant_owner')
        .not('user_id', 'is', null);
    if (membershipError) {
        throw new Error(membershipError.message);
    }

    const { data: tenants, error: tenantError } = await admin.from('tenants').select('id, created_at').in('id', tenantIds);
    if (tenantError) {
        throw new Error(tenantError.message);
    }
    const tenantCreated = new Map((tenants ?? []).map((t) => [t.id as string, t.created_at as string]));

    const userIds = Array.from(new Set((memberships ?? []).map((m) => m.user_id as string)));
    const { data: profiles, error: profileError } = await admin
        .from('user_profiles')
        .select('id, email, setup_email_reminders')
        .in('id', userIds);
    if (profileError) {
        throw new Error(profileError.message);
    }
    const profileById = new Map(
        (profiles ?? []).map((p) => [
            p.id as string,
            {
                email: (p.email as string | null) ?? '',
                setup_email_reminders: p.setup_email_reminders !== false,
            },
        ]),
    );

    const recipients: RecipientRow[] = [];
    for (const membership of memberships ?? []) {
        const tenantId = membership.tenant_id as string;
        const userId = membership.user_id as string;
        const pending = pendingByTenant.get(tenantId);
        if (!pending?.length) {
            continue;
        }
        const profile = profileById.get(userId);
        if (!profile?.email || !profile.setup_email_reminders) {
            continue;
        }
        const createdAt = tenantCreated.get(tenantId);
        if (!createdAt) {
            continue;
        }
        recipients.push({
            user_id: userId,
            tenant_id: tenantId,
            pending_items: pending.sort(),
            tenant_created_at: createdAt,
            email: profile.email,
            setup_email_reminders: profile.setup_email_reminders,
        });
    }

    return recipients;
}

export async function runSetupReminders(asOf: Date = new Date()): Promise<SetupRemindersRunResult> {
    const admin = createServiceRoleClient();
    const dayIso = asOf.toISOString().slice(0, 10);

    const { data: inAppCount, error: rpcError } = await admin.rpc('send_daily_setup_reminder_notifications', {
        p_day: dayIso,
    });
    if (rpcError) {
        throw new Error(rpcError.message);
    }

    const recipients = await loadEmailRecipients(admin, asOf);
    let emailAttempted = 0;
    let emailSent = 0;
    let emailLogged = 0;
    let emailSkipped = 0;

    for (const recipient of recipients) {
        const daysSince = daysSinceTenantCreated(new Date(recipient.tenant_created_at), asOf);

        const { data: priorLog } = await admin
            .from('setup_reminder_log')
            .select('sequence_number')
            .eq('tenant_id', recipient.tenant_id)
            .eq('user_id', recipient.user_id)
            .eq('channel', 'email');

        const sentSequences = new Set((priorLog ?? []).map((row) => Number(row.sequence_number)));
        const sequence = nextDueEmailSequence(daysSince, sentSequences);
        if (sequence === null) {
            emailSkipped += 1;
            continue;
        }

        const dedupeKey = setupEmailDedupeKey(recipient.tenant_id, recipient.user_id, sequence);
        const { error: insertError } = await admin.from('setup_reminder_log').insert({
            tenant_id: recipient.tenant_id,
            user_id: recipient.user_id,
            channel: 'email',
            sequence_number: sequence,
            dedupe_key: dedupeKey,
        });
        if (insertError) {
            if (insertError.code === '23505') {
                emailSkipped += 1;
                continue;
            }
            throw new Error(insertError.message);
        }

        emailAttempted += 1;
        const token = createSetupReminderUnsubscribeToken(recipient.user_id);
        const unsubscribeHref = token
            ? absoluteAppUrl(`/api/setup/reminders/unsubscribe?token=${encodeURIComponent(token)}`)
            : absoluteAppUrl('/users/user-account-settings');

        const labels = humanizePendingItems(recipient.pending_items);
        const subject = renderSetupReminderEmailSubject();
        const html = renderSetupReminderEmailHtml({
            recipientEmail: recipient.email,
            pendingItemLabels: labels,
            pendingItemKeys: recipient.pending_items,
            unsubscribeHref,
        });
        const text = renderSetupReminderEmailText({
            recipientEmail: recipient.email,
            pendingItemLabels: labels,
            pendingItemKeys: recipient.pending_items,
            unsubscribeHref,
        });

        const sendResult = await sendEmail({
            to: recipient.email,
            subject,
            html,
            text,
            tags: ['setup-reminder', `seq-${sequence}`],
        });

        if (!sendResult.ok) {
            await admin.from('setup_reminder_log').delete().eq('dedupe_key', dedupeKey);
            throw new Error(sendResult.error);
        }

        if (sendResult.mode === 'sent') {
            emailSent += 1;
        } else {
            emailLogged += 1;
        }
    }

    return {
        ok: true,
        day: dayIso,
        inAppInserted: Number(inAppCount ?? 0),
        emailAttempted,
        emailSent,
        emailLogged,
        emailSkipped,
    };
}