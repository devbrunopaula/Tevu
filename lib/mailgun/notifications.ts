import type { NotificationDraft } from '@/lib/notifications/billing-copy';
import type { NotificationWriter } from '@/lib/stripe/events';

/** Notification failures must not fail the webhook after the load and PDF are saved. */
export function withInboundNotificationGuard(writer: NotificationWriter): NotificationWriter {
    return {
        async insert(draft: NotificationDraft) {
            try {
                await writer.insert(draft);
            } catch (error) {
                console.error('Inbound email notification failed.', error);
            }
        },
    };
}

type TenantMember = { userId: string; role: string };

export async function notifyInboundRateRevision(input: {
    tenantId: string;
    loadId: string;
    loadNumber: string;
    mailgunSignatureToken: string;
    changeSummary: string[];
    listMembers: (tenantId: string) => Promise<TenantMember[]>;
    notifications: NotificationWriter;
}): Promise<void> {
    const members = await input.listMembers(input.tenantId);
    const recipients = members.filter((member) => member.role === 'tenant_owner' || member.role === 'dispatcher');
    const title = 'Updated rate confirmation by email';
    const detail = input.changeSummary.length > 0 ? input.changeSummary.join(' ') : 'Rates on this freight bill were revised.';
    const body = `Freight bill ${input.loadNumber}: ${detail} A new PDF is attached on the load.`;
    const href = `/loads/${input.loadId}`;

    await Promise.all(
        recipients.map((member) =>
            input.notifications.insert({
                tenantId: input.tenantId,
                userId: member.userId,
                type: 'system',
                title,
                body,
                href,
                dedupeKey: `inbound-email-revision:${input.loadId}:${member.userId}:${input.mailgunSignatureToken}`,
            } satisfies NotificationDraft),
        ),
    );
}

export async function notifyInboundRateConfirmation(input: {
    tenantId: string;
    loadId: string;
    loadNumber: string;
    listMembers: (tenantId: string) => Promise<TenantMember[]>;
    notifications: NotificationWriter;
}): Promise<void> {
    const members = await input.listMembers(input.tenantId);
    const recipients = members.filter((member) => member.role === 'tenant_owner' || member.role === 'dispatcher');
    const title = 'Rate confirmation received by email';
    const body = `Freight bill ${input.loadNumber} arrived as a PDF. Open the load to review the parsed details before dispatch.`;
    const href = `/loads/${input.loadId}`;

    await Promise.all(
        recipients.map((member) =>
            input.notifications.insert({
                tenantId: input.tenantId,
                userId: member.userId,
                type: 'system',
                title,
                body,
                href,
                dedupeKey: `inbound-email:${input.loadId}:${member.userId}`,
            } satisfies NotificationDraft),
        ),
    );
}

export async function notifyInboundFuelReceipt(input: {
    tenantId: string;
    receiptNumber: string | null;
    vendor: string | null;
    lineCount: number;
    mailgunSignatureToken: string;
    listMembers: (tenantId: string) => Promise<TenantMember[]>;
    notifications: NotificationWriter;
}): Promise<void> {
    const members = await input.listMembers(input.tenantId);
    const recipients = members.filter((member) => member.role === 'tenant_owner' || member.role === 'dispatcher');
    const receiptLabel = input.receiptNumber ? `Receipt ${input.receiptNumber}` : 'A fuel receipt';
    const vendorLabel = input.vendor ? ` from ${input.vendor}` : '';
    const linesLabel = input.lineCount === 1 ? '1 fuel line' : `${input.lineCount} fuel lines`;
    const title = 'Fuel receipt received by email';
    const body = `${receiptLabel}${vendorLabel} was imported (${linesLabel}).`;
    const href = '/fuel';

    await Promise.all(
        recipients.map((member) =>
            input.notifications.insert({
                tenantId: input.tenantId,
                userId: member.userId,
                type: 'system',
                title,
                body,
                href,
                dedupeKey: `inbound-fuel-receipt:${input.mailgunSignatureToken}:${member.userId}`,
            } satisfies NotificationDraft),
        ),
    );
}