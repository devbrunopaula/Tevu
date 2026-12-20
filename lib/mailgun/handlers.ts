import { countAttachmentFields, firstValidPdfAttachment } from '@/lib/mailgun/attachments';
import { financialFieldsUnchanged, pdfSha256Hex, summarizeFinancialChanges } from '@/lib/mailgun/dedupe';
import { MailgunConfigError, MailgunHttpError } from '@/lib/mailgun/errors';
import { notifyInboundRateConfirmation, notifyInboundRateRevision } from '@/lib/mailgun/notifications';
import { extractInboundRecipientToken } from '@/lib/mailgun/recipient';
import { readMailgunSigningKey, verifyMailgunSignature } from '@/lib/mailgun/signature';
import type { InboundMailgunStore } from '@/lib/mailgun/store';
import { INBOUND_RAW_TEXT_LIMIT, inboundParserPayload, resolveAgentCode, reviewedFieldsFromParsed, timestampForDate } from '@/lib/loads/inbound';
import type { ReviewedLoadFields } from '@/lib/loads/fields';
import { LOAD_DOCUMENTS_BUCKET, buildRateConfirmationPath, isTenantStoragePath } from '@/lib/loads/files';
import { parseRateConfirmation } from '@/lib/ratecon-parser';
import { extractPdfText } from '@/lib/ratecon-pdf';
import type { NotificationWriter } from '@/lib/stripe/events';
import type { SupabaseClient } from '@supabase/supabase-js';

export function mailgunFailureResponse(error: unknown): Response {
    if (error instanceof MailgunHttpError) {
        return Response.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof MailgunConfigError) {
        return Response.json({ error: error.message }, { status: 500 });
    }
    console.error('Mailgun inbound request failed.');
    return Response.json({ error: 'Mailgun inbound request failed.' }, { status: 500 });
}

function stringField(formData: FormData, key: string): string | null {
    const value = formData.get(key);
    return typeof value === 'string' ? value : null;
}

type InboundEmailContext = {
    tenantId: string;
    token: string;
    messageId: string | null;
    recipient: string;
    sender: string | null;
    subject: string | null;
    attachmentCount: number;
};

function buildLoadRecord(
    fields: ReviewedLoadFields,
    parsed: ReturnType<typeof parseRateConfirmation>,
    rawText: string,
    attachment: { fileName: string },
    email: { sender: string | null; subject: string | null; messageId: string | null },
) {
    return {
        load_number: fields.loadNumber,
        origin_city: fields.originCity,
        origin_state: fields.originState,
        destination_city: fields.destinationCity,
        destination_state: fields.destinationState,
        pickup_date: fields.pickupDate,
        delivery_date: fields.deliveryDate,
        pickup_at: timestampForDate(fields.pickupDate, parsed.pickupAt.value),
        delivery_at: timestampForDate(fields.deliveryDate, parsed.deliveryAt.value),
        broker_or_agent: fields.brokerOrAgent,
        agent_code: resolveAgentCode(parsed),
        loaded_miles: fields.loadedMiles,
        linehaul_cents: fields.linehaulCents,
        fsc_cents: fields.fscCents,
        accessorials_cents: fields.accessorialsCents,
        bco_share_percent: fields.bcoSharePercent,
        raw_extracted_text: rawText,
        parsed_payload: inboundParserPayload(parsed, fields, attachment.fileName, email),
    };
}

export async function postInbound(
    request: Request,
    deps: {
        signingKey?: string;
        getStore: () => InboundMailgunStore;
        getServiceClient: () => SupabaseClient;
        getNotifications: () => NotificationWriter;
        extractText?: (bytes: Uint8Array) => Promise<string>;
    },
): Promise<Response> {
    try {
        const signingKey = deps.signingKey ?? readMailgunSigningKey();
        const formData = await request.formData();
        const timestamp = stringField(formData, 'timestamp') ?? '';
        const token = stringField(formData, 'token') ?? '';
        const signature = stringField(formData, 'signature') ?? '';

        verifyMailgunSignature({ timestamp, token, signature, signingKey });

        const store = deps.getStore();
        const existing = await store.findEventBySignatureToken(token);
        if (existing) {
            return Response.json({ ok: true, status: existing.status, duplicate: true });
        }

        const recipient = stringField(formData, 'recipient') ?? stringField(formData, 'To') ?? '';
        const sender = stringField(formData, 'sender') ?? stringField(formData, 'from');
        const subject = stringField(formData, 'subject');
        const messageId = stringField(formData, 'Message-Id') ?? stringField(formData, 'message-id');
        const attachmentCount = countAttachmentFields(formData);

        const addressToken = extractInboundRecipientToken(recipient, stringField(formData, 'To'));
        if (!addressToken) {
            await store.insertEvent({
                tenant_id: null,
                mailgun_signature_token: token,
                message_id: messageId,
                recipient: recipient || '(missing)',
                sender,
                subject,
                attachment_count: attachmentCount,
                status: 'ignored_unknown_recipient',
                load_id: null,
                error_message: null,
                pdf_sha256: null,
            });
            return Response.json({ ok: true, status: 'ignored_unknown_recipient' });
        }

        const inboundAddress = await store.findActiveTenantByToken(addressToken);
        if (!inboundAddress) {
            await store.insertEvent({
                tenant_id: null,
                mailgun_signature_token: token,
                message_id: messageId,
                recipient: recipient || '(missing)',
                sender,
                subject,
                attachment_count: attachmentCount,
                status: 'ignored_unknown_recipient',
                load_id: null,
                error_message: null,
                pdf_sha256: null,
            });
            return Response.json({ ok: true, status: 'ignored_unknown_recipient' });
        }

        const ctx: InboundEmailContext = {
            tenantId: inboundAddress.tenant_id,
            token,
            messageId,
            recipient: recipient || '(missing)',
            sender,
            subject,
            attachmentCount,
        };

        const attachment = await firstValidPdfAttachment(formData);
        if (!attachment) {
            await store.insertEvent({
                tenant_id: ctx.tenantId,
                mailgun_signature_token: token,
                message_id: messageId,
                recipient: ctx.recipient,
                sender,
                subject,
                attachment_count: attachmentCount,
                status: 'ignored_no_pdf',
                load_id: null,
                error_message: null,
                pdf_sha256: null,
            });
            return Response.json({ ok: true, status: 'ignored_no_pdf' });
        }

        const pdfSha256 = pdfSha256Hex(attachment.bytes);
        const duplicateLoadId = await store.findLoadIdByPdfHash(ctx.tenantId, pdfSha256);
        if (duplicateLoadId) {
            await store.insertEvent({
                tenant_id: ctx.tenantId,
                mailgun_signature_token: token,
                message_id: messageId,
                recipient: ctx.recipient,
                sender,
                subject,
                attachment_count: attachmentCount,
                status: 'ignored_duplicate',
                load_id: duplicateLoadId,
                error_message: null,
                pdf_sha256: pdfSha256,
            });
            return Response.json({ ok: true, status: 'ignored_duplicate', load_id: duplicateLoadId });
        }

        const service = deps.getServiceClient();
        let storagePath: string | null = null;
        try {
            const extractText = deps.extractText ?? extractPdfText;
            let rawText = '';
            try {
                rawText = (await extractText(attachment.bytes)).slice(0, INBOUND_RAW_TEXT_LIMIT);
            } catch {
                await store.insertEvent({
                    tenant_id: ctx.tenantId,
                    mailgun_signature_token: token,
                    message_id: messageId,
                    recipient: ctx.recipient,
                    sender,
                    subject,
                    attachment_count: attachmentCount,
                    status: 'failed',
                    load_id: null,
                    error_message: 'Could not read PDF text.',
                    pdf_sha256: pdfSha256,
                });
                return Response.json({ ok: true, status: 'failed' });
            }

            const parsed = parseRateConfirmation(rawText);
            const reviewed = reviewedFieldsFromParsed(parsed);
            if (!reviewed.ok) {
                await store.insertEvent({
                    tenant_id: ctx.tenantId,
                    mailgun_signature_token: token,
                    message_id: messageId,
                    recipient: ctx.recipient,
                    sender,
                    subject,
                    attachment_count: attachmentCount,
                    status: 'failed',
                    load_id: null,
                    error_message: reviewed.error,
                    pdf_sha256: pdfSha256,
                });
                return Response.json({ ok: true, status: 'failed' });
            }

            const fields = reviewed.fields;
            const emailMeta = { sender, subject, messageId };
            const loadRecord = buildLoadRecord(fields, parsed, rawText, attachment, emailMeta);
            const incomingFinancials = {
                linehaul_cents: fields.linehaulCents,
                fsc_cents: fields.fscCents,
                accessorials_cents: fields.accessorialsCents,
            };

            const freightBill = fields.loadNumber?.trim() ?? '';
            const existingLoad = freightBill ? await store.findLatestLoadByFreightBill(ctx.tenantId, freightBill) : null;

            if (existingLoad) {
                if (financialFieldsUnchanged(existingLoad, incomingFinancials)) {
                    await store.insertEvent({
                        tenant_id: ctx.tenantId,
                        mailgun_signature_token: token,
                        message_id: messageId,
                        recipient: ctx.recipient,
                        sender,
                        subject,
                        attachment_count: attachmentCount,
                        status: 'ignored_duplicate',
                        load_id: existingLoad.id,
                        error_message: null,
                        pdf_sha256: pdfSha256,
                    });
                    return Response.json({ ok: true, status: 'ignored_duplicate', load_id: existingLoad.id });
                }

                storagePath = buildRateConfirmationPath(ctx.tenantId, attachment.fileName);
                const uploaded = await service.storage.from(LOAD_DOCUMENTS_BUCKET).upload(storagePath, attachment.bytes, {
                    contentType: 'application/pdf',
                    upsert: false,
                });
                if (uploaded.error || !isTenantStoragePath(ctx.tenantId, storagePath)) {
                    await store.insertEvent({
                        tenant_id: ctx.tenantId,
                        mailgun_signature_token: token,
                        message_id: messageId,
                        recipient: ctx.recipient,
                        sender,
                        subject,
                        attachment_count: attachmentCount,
                        status: 'failed',
                        load_id: null,
                        error_message: 'Could not store PDF.',
                        pdf_sha256: pdfSha256,
                    });
                    return Response.json({ ok: true, status: 'failed' });
                }

                const priorFinancials = {
                    linehaul_cents: existingLoad.linehaul_cents,
                    fsc_cents: existingLoad.fsc_cents,
                    accessorials_cents: existingLoad.accessorials_cents,
                };

                await store.updateLoadFinancials({
                    tenantId: ctx.tenantId,
                    loadId: existingLoad.id,
                    load: loadRecord,
                });
                await store.attachLoadDocument({
                    tenantId: ctx.tenantId,
                    loadId: existingLoad.id,
                    document: {
                        storage_path: storagePath,
                        file_name: attachment.fileName,
                        file_size_bytes: attachment.bytes.byteLength,
                    },
                });

                await store.insertEvent({
                    tenant_id: ctx.tenantId,
                    mailgun_signature_token: token,
                    message_id: messageId,
                    recipient: ctx.recipient,
                    sender,
                    subject,
                    attachment_count: attachmentCount,
                    status: 'updated_revision',
                    load_id: existingLoad.id,
                    error_message: null,
                    pdf_sha256: pdfSha256,
                });

                const changeSummary = summarizeFinancialChanges(priorFinancials, incomingFinancials);
                await notifyInboundRateRevision({
                    tenantId: ctx.tenantId,
                    loadId: existingLoad.id,
                    loadNumber: fields.loadNumber ?? 'Load',
                    mailgunSignatureToken: token,
                    changeSummary,
                    listMembers: (id) => store.listNotifyMembers(id),
                    notifications: deps.getNotifications(),
                });

                return Response.json({ ok: true, status: 'updated_revision', load_id: existingLoad.id });
            }

            storagePath = buildRateConfirmationPath(ctx.tenantId, attachment.fileName);
            const uploaded = await service.storage.from(LOAD_DOCUMENTS_BUCKET).upload(storagePath, attachment.bytes, {
                contentType: 'application/pdf',
                upsert: false,
            });
            if (uploaded.error || !isTenantStoragePath(ctx.tenantId, storagePath)) {
                await store.insertEvent({
                    tenant_id: ctx.tenantId,
                    mailgun_signature_token: token,
                    message_id: messageId,
                    recipient: ctx.recipient,
                    sender,
                    subject,
                    attachment_count: attachmentCount,
                    status: 'failed',
                    load_id: null,
                    error_message: 'Could not store PDF.',
                    pdf_sha256: pdfSha256,
                });
                return Response.json({ ok: true, status: 'failed' });
            }

            const loadId = await store.insertLoad({
                tenantId: ctx.tenantId,
                load: loadRecord,
                document: {
                    storage_path: storagePath,
                    file_name: attachment.fileName,
                    file_size_bytes: attachment.bytes.byteLength,
                },
            });

            await store.insertEvent({
                tenant_id: ctx.tenantId,
                mailgun_signature_token: token,
                message_id: messageId,
                recipient: ctx.recipient,
                sender,
                subject,
                attachment_count: attachmentCount,
                status: 'processed',
                load_id: loadId,
                error_message: null,
                pdf_sha256: pdfSha256,
            });

            await notifyInboundRateConfirmation({
                tenantId: ctx.tenantId,
                loadId,
                loadNumber: fields.loadNumber ?? 'Load',
                listMembers: (id) => store.listNotifyMembers(id),
                notifications: deps.getNotifications(),
            });

            return Response.json({ ok: true, status: 'processed', loadId });
        } catch (error) {
            if (storagePath) {
                await service.storage.from(LOAD_DOCUMENTS_BUCKET).remove([storagePath]);
            }
            const message = error instanceof Error ? error.message : 'Inbound processing failed.';
            await store.insertEvent({
                tenant_id: ctx.tenantId,
                mailgun_signature_token: token,
                message_id: messageId,
                recipient: ctx.recipient,
                sender,
                subject,
                attachment_count: attachmentCount,
                status: 'failed',
                load_id: null,
                error_message: message.slice(0, 500),
                pdf_sha256: pdfSha256,
            });
            return Response.json({ ok: true, status: 'failed' });
        }
    } catch (error) {
        return mailgunFailureResponse(error);
    }
}