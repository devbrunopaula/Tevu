'use server';

import { signedAvatarUrls } from '@/lib/communication/avatars';
import { requireCommunicationAccess } from '@/lib/communication/access';
import { mailboxSendInput } from '@/lib/mailbox/compose';
import { type ComposeDraftFields, mailboxRpcRecipientIds } from '@/lib/mailbox/compose-submit';
import { mailLegalName, mailTeammatesFromMembers, resolveMailboxRecipients, type MailTeammate } from '@/lib/mailbox/directory';
import { mailboxMessagePath } from '@/lib/mailbox/paths';
import {
    MAIL_ATTACHMENTS_BUCKET,
    MAIL_SIGNED_URL_TTL_SECONDS,
    assertAttachment,
    attachmentPresentation,
    buildMailAttachmentPath,
    isAllowedAttachmentMime,
    isMailAttachmentPath,
    MAX_ATTACHMENT_BYTES,
    resolveAttachmentMimeType,
    isMailFolder,
    isMailLabel,
    mailTextPreview,
    splitPersonName,
    storageFolder,
    vristoFolder,
    type MailLabel,
} from '@/lib/mailbox/content';
import { createClient } from '@/lib/supabase/server';

export type MailboxViewer = {
    userId: string;
    tenantId: string;
    email: string;
    name: string;
};

export type MailboxAttachment = {
    name: string;
    size: string;
    type: string;
    url: string | null;
};

export type MailboxMail = {
    id: string;
    mailId: string;
    path: string;
    avatarUrl: string | null;
    personId: string | null;
    firstName: string;
    lastName: string;
    email: string;
    date: string;
    time: string;
    title: string;
    displayDescription: string;
    type: string;
    isImportant: boolean;
    isStar: boolean;
    group: string;
    isUnread: boolean;
    description: string;
    attachments: MailboxAttachment[] | null;
    senderId: string | null;
    senderName: string;
    toUserIds: string[];
    ccUserIds: string[];
};

export type MailboxPayload = {
    viewer: MailboxViewer;
    mails: MailboxMail[];
    directory: MailTeammate[];
};

type ActionResult = { ok: true; mailId?: string } | { ok: false; error: string };

export type UploadedComposeAttachment = {
    id: string;
    mailId: string;
    name: string;
    size: string;
    type: string;
    storagePath: string;
};

type ParsedMailboxForm = {
    subject: string;
    html: string;
    parentMailId: string | null;
    asDraft: boolean;
    draftMailId: string | null;
    toIds: string[];
    ccIds: string[];
};

type MailboxFormError = { ok: false; error: string };

function isMailboxFormError(value: ParsedMailboxForm | MailboxFormError): value is MailboxFormError {
    return 'ok' in value && value.ok === false;
}

async function parseMailboxForm(formData: FormData, teammates: MailTeammate[], directory: MemberRow[]): Promise<ParsedMailboxForm | MailboxFormError> {
    const to = resolveMailboxRecipients(String(formData.get('to') ?? ''), teammates);
    if (!to.ok) {
        return to;
    }
    const cc = resolveMailboxRecipients(String(formData.get('cc') ?? ''), teammates);
    if (!cc.ok) {
        return cc;
    }
    const parsed = mailboxSendInput({
        to: to.emails.join(', '),
        cc: cc.emails.join(', '),
        subject: String(formData.get('subject') ?? ''),
        html: String(formData.get('html') ?? ''),
        parentMailId: String(formData.get('parentMailId') ?? ''),
        draft: String(formData.get('draft') ?? '') === '1',
        draftMailId: String(formData.get('draftMailId') ?? ''),
    });
    if (!parsed.ok) {
        return parsed;
    }
    const byEmail = new Map<string, string>();
    for (const member of directory) {
        if (member.email) {
            byEmail.set(member.email.trim().toLowerCase(), member.user_id);
        }
    }
    const toIds: string[] = [];
    for (const email of to.emails) {
        const userId = byEmail.get(email);
        if (!userId) {
            return { ok: false, error: 'Choose someone in this carrier.' };
        }
        if (!toIds.includes(userId)) {
            toIds.push(userId);
        }
    }
    const ccIds: string[] = [];
    for (const email of cc.emails) {
        const userId = byEmail.get(email);
        if (!userId) {
            return { ok: false, error: 'Choose someone in this carrier.' };
        }
        if (toIds.includes(userId) || ccIds.includes(userId)) {
            continue;
        }
        ccIds.push(userId);
    }
    return {
        subject: parsed.subject,
        html: parsed.html,
        parentMailId: parsed.parentMailId,
        asDraft: parsed.asDraft,
        draftMailId: parsed.draftMailId,
        toIds,
        ccIds,
    };
}

function composeDraftFormData(fields: ComposeDraftFields): FormData {
    const draftForm = new FormData();
    draftForm.set('to', fields.to);
    draftForm.set('cc', fields.cc);
    draftForm.set('subject', fields.subject);
    draftForm.set('html', fields.html ?? '');
    draftForm.set('draft', '1');
    if (fields.parentMailId) {
        draftForm.set('parentMailId', fields.parentMailId);
    }
    if (fields.draftMailId) {
        draftForm.set('draftMailId', fields.draftMailId);
    }
    return draftForm;
}

async function ensureMailboxComposeDraft(
    supabase: ReturnType<typeof createClient>,
    tenantId: string,
    fields: ComposeDraftFields,
    teammates: MailTeammate[],
    members: MemberRow[],
): Promise<{ ok: true; mailId: string } | { ok: false; error: string }> {
    const parsed = await parseMailboxForm(composeDraftFormData(fields), teammates, members);
    if (isMailboxFormError(parsed)) {
        return parsed;
    }
    const ensureDraft: ParsedMailboxForm = {
        ...parsed,
        asDraft: true,
        draftMailId: parsed.draftMailId,
    };
    if (!ensureDraft.draftMailId) {
        const created = await rpcDeliverMailbox(supabase, tenantId, ensureDraft);
        if (isMailDeliveryError(created)) {
            return created;
        }
        ensureDraft.draftMailId = created.mailId;
    } else {
        const updated = await rpcDeliverMailbox(supabase, tenantId, ensureDraft);
        if (isMailDeliveryError(updated)) {
            return updated;
        }
    }
    return { ok: true, mailId: ensureDraft.draftMailId! };
}

async function storageObjectSize(supabase: ReturnType<typeof createClient>, storagePath: string): Promise<number | null> {
    const info = await supabase.storage.from(MAIL_ATTACHMENTS_BUCKET).info(storagePath);
    if (info.error || !info.data) {
        return null;
    }
    const size = info.data.size;
    return typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : null;
}

type StoredMailAttachment = {
    id: string;
    file_name: string;
    mime_type: string;
    size_bytes: number;
    storage_path: string;
};

async function storeMailAttachments(
    supabase: ReturnType<typeof createClient>,
    tenantId: string,
    mailId: string,
    files: File[],
): Promise<{ ok: true; rows: StoredMailAttachment[] } | { ok: false; error: string }> {
    const rows: StoredMailAttachment[] = [];
    for (const file of files) {
        const problem = assertAttachment({ name: file.name, type: file.type || 'application/octet-stream', size: file.size });
        if (problem) {
            return { ok: false, error: problem };
        }
        const storagePath = buildMailAttachmentPath(tenantId, mailId, file.name);
        const bytes = new Uint8Array(await file.arrayBuffer());
        const uploaded = await supabase.storage.from(MAIL_ATTACHMENTS_BUCKET).upload(storagePath, bytes, {
            contentType: file.type || 'application/octet-stream',
            upsert: false,
        });
        if (uploaded.error) {
            return { ok: false, error: 'Could not store that attachment.' };
        }
        const inserted = await supabase
            .from('mail_attachments')
            .insert({
                tenant_id: tenantId,
                mail_id: mailId,
                storage_path: storagePath,
                file_name: file.name.slice(0, 180),
                mime_type: file.type || 'application/octet-stream',
                size_bytes: file.size,
            })
            .select('id, file_name, mime_type, size_bytes, storage_path')
            .single();
        if (inserted.error || !inserted.data) {
            return { ok: false, error: 'Could not store that attachment.' };
        }
        rows.push(inserted.data as StoredMailAttachment);
    }
    return { ok: true, rows };
}

type MailDeliveryResult = { mailId: string };

function isMailDeliveryError(value: MailDeliveryResult | MailboxFormError): value is MailboxFormError {
    return 'ok' in value && value.ok === false;
}

async function rpcDeliverMailbox(
    supabase: ReturnType<typeof createClient>,
    tenantId: string,
    input: ParsedMailboxForm,
): Promise<MailDeliveryResult | MailboxFormError> {
    const recipients = mailboxRpcRecipientIds(input.toIds, input.ccIds);
    const { data: mailId, error } = input.draftMailId
        ? await supabase.rpc(input.asDraft ? 'save_mail_draft' : 'send_saved_draft', {
              p_tenant_id: tenantId,
              p_mail_id: input.draftMailId,
              p_subject: input.subject,
              p_body: input.html,
              p_label: null,
              p_parent_id: input.parentMailId,
              ...recipients,
          })
        : await supabase.rpc('deliver_mail', {
              p_tenant_id: tenantId,
              p_subject: input.subject,
              p_body: input.html,
              p_label: null,
              p_parent_id: input.parentMailId,
              p_as_draft: input.asDraft,
              ...recipients,
          });
    if (error || typeof mailId !== 'string') {
        return { ok: false, error: friendly(error?.message ?? '', 'Could not send that message.') };
    }
    return { mailId };
}

type MemberRow = { user_id: string; full_name: string | null; email: string | null; avatar_path?: string | null; role?: string | null };

type RecipientRow = {
    id: string;
    mail_id: string;
    folder: string;
    is_read: boolean;
    is_starred: boolean;
    is_important: boolean;
    created_at: string;
    mail_messages: {
        id: string;
        subject: string;
        body: string;
        label: string | null;
        sender_id: string;
        created_at: string;
        draft_recipient_ids?: string[] | null;
        to_recipient_ids?: string[] | null;
        cc_recipient_ids?: string[] | null;
    } | null;
};

function friendly(message: string, fallback: string): string {
    if (/subject is required/i.test(message)) {
        return 'Subject is required.';
    }
    if (/not a member|not in this tenant|recipient/i.test(message)) {
        return 'Choose someone in this carrier.';
    }
    if (/reply target/i.test(message)) {
        return 'That message is not in this carrier.';
    }
    if (/draft is not yours|already sent/i.test(message)) {
        return 'That draft is no longer available.';
    }
    return fallback;
}

export async function loadMailbox(): Promise<MailboxPayload | null> {
    const gate = await requireCommunicationAccess('/apps/mailbox');
    if (!gate.ok) {
        return null;
    }
    const supabase = createClient();
    const { access } = gate;
    const { data, error } = await supabase
        .from('mail_recipients')
        .select('id, mail_id, folder, is_read, is_starred, is_important, created_at')
        .eq('tenant_id', access.tenantId)
        .order('created_at', { ascending: false });
    if (error || !data) {
        return { viewer: viewerFrom(access), mails: [], directory: [] };
    }
    const recipientRows = data as Array<Omit<RecipientRow, 'mail_messages'>>;
    const messageIds = recipientRows.map((row) => row.mail_id);
    const [messageResult, directoryResult, counterpartyResult, attachmentResult] = await Promise.all([
        messageIds.length > 0
            ? supabase.from('mail_messages').select('id, subject, body, label, sender_id, created_at, draft_recipient_ids, to_recipient_ids, cc_recipient_ids').eq('tenant_id', access.tenantId).in('id', messageIds)
            : Promise.resolve({ data: [] as Array<NonNullable<RecipientRow['mail_messages']>> }),
        supabase.rpc('list_tenant_members', { p_tenant_id: access.tenantId }),
        supabase.rpc('mail_counterparties', { p_tenant_id: access.tenantId }),
        messageIds.length > 0
            ? supabase.from('mail_attachments').select('mail_id, file_name, mime_type, size_bytes, storage_path').in('mail_id', messageIds).eq('tenant_id', access.tenantId)
            : Promise.resolve({ data: [] as Array<{ mail_id: string; file_name: string; mime_type: string; size_bytes: number; storage_path: string }> }),
    ]);
    const messages = new Map<string, NonNullable<RecipientRow['mail_messages']>>();
    for (const message of (messageResult.data ?? []) as Array<NonNullable<RecipientRow['mail_messages']>>) {
        messages.set(message.id, message);
    }
    const rows: RecipientRow[] = recipientRows.map((row) => ({ ...row, mail_messages: messages.get(row.mail_id) ?? null }));
    const members = new Map<string, MemberRow>();
    for (const member of (directoryResult.data ?? []) as MemberRow[]) {
        members.set(member.user_id, member);
    }
    const addressed = new Map<string, MemberRow>();
    for (const row of (counterpartyResult.data ?? []) as Array<{ mail_id: string; user_id: string; full_name: string | null; email: string | null; avatar_path?: string | null }>) {
        if (!addressed.has(row.mail_id)) {
            addressed.set(row.mail_id, { user_id: row.user_id, full_name: row.full_name, email: row.email, avatar_path: row.avatar_path ?? null });
        }
    }
    const avatarPromise = signedAvatarUrls(
        Array.from(members.values()).map((member) => ({
            userId: member.user_id,
            avatarPath: member.avatar_path,
        })),
    );
    const files = ((attachmentResult.data ?? []) as Array<{ mail_id: string; file_name: string; mime_type: string; size_bytes: number; storage_path: string }>).filter((file) =>
        isMailAttachmentPath(access.tenantId, file.storage_path),
    );
    const signedFiles = await Promise.all(
        files.map(async (file) => {
            const signed = await supabase.storage.from(MAIL_ATTACHMENTS_BUCKET).createSignedUrl(file.storage_path, MAIL_SIGNED_URL_TTL_SECONDS);
            return {
                mailId: file.mail_id,
                attachment: { ...attachmentPresentation(file.file_name, file.mime_type, file.size_bytes), url: signed.data?.signedUrl ?? null },
            };
        }),
    );
    const avatars = await avatarPromise;
    const attachments = new Map<string, MailboxAttachment[]>();
    for (const file of signedFiles) {
        const list = attachments.get(file.mailId) ?? [];
        list.push(file.attachment);
        attachments.set(file.mailId, list);
    }

    const mails = rows.flatMap((row) => {
        const message = row.mail_messages;
        if (!message) {
            return [];
        }
        const ccUserIds = (message.cc_recipient_ids ?? []).filter((userId) => userId && userId !== message.sender_id);
        const storedTo = (message.to_recipient_ids ?? []).filter((userId) => userId && userId !== message.sender_id);
        const draftIds = (message.draft_recipient_ids ?? []).filter((userId) => userId && userId !== message.sender_id && !ccUserIds.includes(userId));
        const toUserIds = storedTo.length > 0 ? storedTo : row.folder === 'draft' ? draftIds : [];
        const draftPeople = (message.draft_recipient_ids ?? []).map((userId) => members.get(userId)).filter((member): member is MemberRow => Boolean(member));
        const draftPerson = draftPeople.find((member) => member.user_id !== message.sender_id) ?? draftPeople[0];
        const sender = members.get(message.sender_id);
        const person =
            row.folder === 'draft'
                ? (draftPerson ?? members.get(message.sender_id))
                : row.folder === 'sent'
                  ? (addressed.get(row.mail_id) ?? members.get(message.sender_id))
                  : members.get(message.sender_id);
        const email =
            row.folder === 'draft' && draftPeople.length > 0
                ? draftPeople
                      .map((member) => member.email)
                      .filter(Boolean)
                      .join(', ')
                : (person?.email ?? '');
        const name = splitPersonName(person?.full_name, person?.email);
        const avatarUrl = person ? (avatars.get(person.user_id) ?? null) : null;
        const files = attachments.get(row.mail_id) ?? [];
        return [
            {
                id: row.id,
                mailId: row.mail_id,
                path: avatarUrl ? 'photo' : '',
                avatarUrl,
                personId: person?.user_id ?? null,
                firstName: name.firstName,
                lastName: name.lastName,
                email,
                // Raw ISO. The mailbox screen formats the clock and the relative
                // time in the browser so the stamp is the viewer's timezone.
                date: message.created_at,
                time: message.created_at,
                title: message.subject,
                displayDescription: mailTextPreview(message.body),
                type: vristoFolder(row.folder),
                isImportant: row.is_important,
                isStar: row.is_starred,
                group: message.label ?? '',
                isUnread: !row.is_read,
                description: message.body,
                attachments: files.length > 0 ? files : null,
                senderId: message.sender_id,
                senderName: mailLegalName(sender?.full_name, sender?.email),
                toUserIds,
                ccUserIds,
            },
        ];
    });

    const directoryMembers: MemberRow[] = [];
    members.forEach((member) => directoryMembers.push(member));
    return { viewer: viewerFrom(access), mails, directory: mailTeammatesFromMembers(directoryMembers, avatars) };
}

function viewerFrom(access: { userId: string; tenantId: string; email: string; account: { name: string } }): MailboxViewer {
    return {
        userId: access.userId,
        tenantId: access.tenantId,
        email: access.email,
        name: access.account.name,
    };
}

export async function sendMailbox(formData: FormData): Promise<ActionResult> {
    try {
        return await sendMailboxForm(formData);
    } catch (error) {
        const message = error instanceof Error ? error.message : '';
        return { ok: false, error: friendly(message, 'Could not send that message.') };
    }
}

async function sendMailboxForm(formData: FormData): Promise<ActionResult> {
    const gate = await requireCommunicationAccess('/apps/mailbox');
    if (!gate.ok) {
        return gate;
    }
    const supabase = createClient();
    const { data: directory, error: directoryError } = await supabase.rpc('list_tenant_members', { p_tenant_id: gate.access.tenantId });
    if (directoryError) {
        return { ok: false, error: 'Could not read people in this carrier.' };
    }
    const members = (directory ?? []) as MemberRow[];
    const teammates = mailTeammatesFromMembers(members);
    const parsed = await parseMailboxForm(formData, teammates, members);
    if (isMailboxFormError(parsed)) {
        return parsed;
    }
    const delivery = await rpcDeliverMailbox(supabase, gate.access.tenantId, parsed);
    if (isMailDeliveryError(delivery)) {
        return delivery;
    }
    const { mailId } = delivery;

    const files = formData.getAll('file').filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const stored = await storeMailAttachments(supabase, gate.access.tenantId, mailId, files);
    if (!stored.ok) {
        return { ok: false, error: stored.error };
    }

    return { ok: true, mailId };
}

export type PrepareMailboxComposeAttachmentInput = ComposeDraftFields & {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
};

/** Step A: ensure draft, validate metadata, return a short-lived signed upload URL (no file bytes). */
export async function prepareMailboxComposeAttachmentUpload(
    input: PrepareMailboxComposeAttachmentInput,
): Promise<
    | { ok: true; mailId: string; storagePath: string; path: string; token: string; signedUrl: string }
    | { ok: false; error: string }
> {
    try {
        const gate = await requireCommunicationAccess('/apps/mailbox');
        if (!gate.ok) {
            return gate;
        }
        const problem = assertAttachment({
            name: input.fileName,
            type: input.mimeType,
            size: input.sizeBytes,
        });
        if (problem) {
            return { ok: false, error: problem };
        }
        const mimeType = resolveAttachmentMimeType(input.fileName, input.mimeType);
        if (!isAllowedAttachmentMime(mimeType)) {
            return { ok: false, error: 'That file type cannot be attached.' };
        }
        if (input.sizeBytes > MAX_ATTACHMENT_BYTES) {
            return { ok: false, error: 'Attachments must be 20 MB or smaller.' };
        }
        const supabase = createClient();
        const { data: directory, error: directoryError } = await supabase.rpc('list_tenant_members', { p_tenant_id: gate.access.tenantId });
        if (directoryError) {
            return { ok: false, error: 'Could not read people in this carrier.' };
        }
        const members = (directory ?? []) as MemberRow[];
        const teammates = mailTeammatesFromMembers(members);
        const draft = await ensureMailboxComposeDraft(supabase, gate.access.tenantId, input, teammates, members);
        if (!draft.ok) {
            return draft;
        }
        const mailId = draft.mailId;
        const storagePath = buildMailAttachmentPath(gate.access.tenantId, mailId, input.fileName);
        if (!isMailAttachmentPath(gate.access.tenantId, storagePath)) {
            return { ok: false, error: 'Could not store that attachment.' };
        }
        const signed = await supabase.storage.from(MAIL_ATTACHMENTS_BUCKET).createSignedUploadUrl(storagePath);
        if (signed.error || !signed.data) {
            return { ok: false, error: 'Could not store that attachment.' };
        }
        return {
            ok: true,
            mailId,
            storagePath,
            path: signed.data.path,
            token: signed.data.token,
            signedUrl: signed.data.signedUrl,
        };
    } catch (error) {
        const message = error instanceof Error ? error.message : '';
        return { ok: false, error: friendly(message, 'Could not store that attachment.') };
    }
}

/** Step C: after the browser uploads to storage, record mail_attachments metadata. */
export async function finalizeMailboxComposeAttachmentUpload(input: {
    mailId: string;
    storagePath: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
}): Promise<{ ok: true; mailId: string; attachment: UploadedComposeAttachment } | { ok: false; error: string }> {
    try {
        const gate = await requireCommunicationAccess('/apps/mailbox');
        if (!gate.ok) {
            return gate;
        }
        if (!isMailAttachmentPath(gate.access.tenantId, input.storagePath)) {
            return { ok: false, error: 'That attachment is not available.' };
        }
        const problem = assertAttachment({
            name: input.fileName,
            type: input.mimeType,
            size: input.sizeBytes,
        });
        if (problem) {
            return { ok: false, error: problem };
        }
        const mimeType = resolveAttachmentMimeType(input.fileName, input.mimeType);
        const supabase = createClient();
        const existing = await supabase
            .from('mail_attachments')
            .select('id, file_name, mime_type, size_bytes, storage_path')
            .eq('tenant_id', gate.access.tenantId)
            .eq('mail_id', input.mailId)
            .eq('storage_path', input.storagePath)
            .maybeSingle();
        if (existing.data) {
            const row = existing.data as StoredMailAttachment;
            const presentation = attachmentPresentation(row.file_name, row.mime_type, row.size_bytes);
            return {
                ok: true,
                mailId: input.mailId,
                attachment: {
                    id: row.id,
                    mailId: input.mailId,
                    name: presentation.name,
                    size: presentation.size,
                    type: presentation.type,
                    storagePath: row.storage_path,
                },
            };
        }
        const storedSize = await storageObjectSize(supabase, input.storagePath);
        if (storedSize === null) {
            return { ok: false, error: 'Could not store that attachment.' };
        }
        if (storedSize > MAX_ATTACHMENT_BYTES || Math.abs(storedSize - input.sizeBytes) > 512) {
            await supabase.storage.from(MAIL_ATTACHMENTS_BUCKET).remove([input.storagePath]);
            return { ok: false, error: 'Attachments must be 20 MB or smaller.' };
        }
        const inserted = await supabase
            .from('mail_attachments')
            .insert({
                tenant_id: gate.access.tenantId,
                mail_id: input.mailId,
                storage_path: input.storagePath,
                file_name: input.fileName.slice(0, 180),
                mime_type: mimeType,
                size_bytes: input.sizeBytes,
            })
            .select('id, file_name, mime_type, size_bytes, storage_path')
            .single();
        if (inserted.error || !inserted.data) {
            await supabase.storage.from(MAIL_ATTACHMENTS_BUCKET).remove([input.storagePath]);
            return { ok: false, error: 'Could not store that attachment.' };
        }
        const row = inserted.data as StoredMailAttachment;
        const presentation = attachmentPresentation(row.file_name, row.mime_type, row.size_bytes);
        return {
            ok: true,
            mailId: input.mailId,
            attachment: {
                id: row.id,
                mailId: input.mailId,
                name: presentation.name,
                size: presentation.size,
                type: presentation.type,
                storagePath: row.storage_path,
            },
        };
    } catch (error) {
        const message = error instanceof Error ? error.message : '';
        return { ok: false, error: friendly(message, 'Could not store that attachment.') };
    }
}

export async function removeMailboxComposeAttachment(input: { mailId: string; storagePath: string }): Promise<ActionResult> {
    try {
        const gate = await requireCommunicationAccess('/apps/mailbox');
        if (!gate.ok) {
            return gate;
        }
        if (!isMailAttachmentPath(gate.access.tenantId, input.storagePath)) {
            return { ok: false, error: 'That attachment is not available.' };
        }
        const supabase = createClient();
        const { data: row, error } = await supabase
            .from('mail_attachments')
            .select('id')
            .eq('tenant_id', gate.access.tenantId)
            .eq('mail_id', input.mailId)
            .eq('storage_path', input.storagePath)
            .maybeSingle();
        if (error || !row) {
            return { ok: false, error: 'That attachment is not available.' };
        }
        await supabase.storage.from(MAIL_ATTACHMENTS_BUCKET).remove([input.storagePath]);
        const removed = await supabase.from('mail_attachments').delete().eq('tenant_id', gate.access.tenantId).eq('id', row.id);
        if (removed.error) {
            return { ok: false, error: 'Could not remove that attachment.' };
        }
        return { ok: true };
    } catch (error) {
        const message = error instanceof Error ? error.message : '';
        return { ok: false, error: friendly(message, 'Could not remove that attachment.') };
    }
}

export async function updateMailbox(input: {
    rowIds?: string[];
    mailIds?: string[];
    folder?: string;
    isRead?: boolean;
    isStarred?: boolean;
    isImportant?: boolean;
    label?: MailLabel | null;
}): Promise<ActionResult> {
    const gate = await requireCommunicationAccess('/apps/mailbox');
    if (!gate.ok) {
        return gate;
    }
    const supabase = createClient();
    const rowIds = (input.rowIds ?? []).filter((id) => id.length > 0);
    const mailIds = (input.mailIds ?? []).filter((id) => id.length > 0);
    if (rowIds.length > 0) {
        const patch: { folder?: string; is_read?: boolean; read_at?: string | null; is_starred?: boolean; is_important?: boolean } = {};
        if (input.folder) {
            const folder = storageFolder(input.folder);
            if (!folder || !isMailFolder(folder)) {
                return { ok: false, error: 'That folder is not available.' };
            }
            patch.folder = folder;
        }
        if (typeof input.isRead === 'boolean') {
            patch.is_read = input.isRead;
            patch.read_at = input.isRead ? new Date().toISOString() : null;
        }
        if (typeof input.isStarred === 'boolean') {
            patch.is_starred = input.isStarred;
        }
        if (typeof input.isImportant === 'boolean') {
            patch.is_important = input.isImportant;
        }
        if (Object.keys(patch).length > 0) {
            const { error } = await supabase.from('mail_recipients').update(patch).eq('tenant_id', gate.access.tenantId).in('id', rowIds);
            if (error) {
                return { ok: false, error: 'Could not update that message.' };
            }
        }
        if (typeof input.isRead === 'boolean') {
            const { data } = await supabase.from('mail_recipients').select('mail_id').eq('tenant_id', gate.access.tenantId).in('id', rowIds);
            const hrefs = ((data ?? []) as Array<{ mail_id: string }>).map((row) => mailboxMessagePath(row.mail_id));
            if (hrefs.length > 0) {
                await supabase
                    .from('notifications')
                    .update({ read: input.isRead, read_at: input.isRead ? new Date().toISOString() : null })
                    .eq('tenant_id', gate.access.tenantId)
                    .eq('type', 'message')
                    .in('href', hrefs);
            }
        }
    }
    if (mailIds.length > 0 && input.label !== undefined) {
        if (input.label !== null && !isMailLabel(input.label)) {
            return { ok: false, error: 'That category is not available.' };
        }
        const { error } = await supabase.from('mail_messages').update({ label: input.label }).eq('tenant_id', gate.access.tenantId).in('id', mailIds);
        if (error) {
            return { ok: false, error: 'Could not update that category.' };
        }
    }
    return { ok: true };
}

export async function deleteMailbox(input: { rowIds: string[] }): Promise<ActionResult> {
    const gate = await requireCommunicationAccess('/apps/mailbox');
    if (!gate.ok) {
        return gate;
    }
    const rowIds = input.rowIds.filter((id) => id.length > 0);
    if (rowIds.length === 0) {
        return { ok: true };
    }
    const supabase = createClient();
    const { error } = await supabase.from('mail_recipients').delete().eq('tenant_id', gate.access.tenantId).in('id', rowIds);
    if (error) {
        return { ok: false, error: 'Could not delete that message.' };
    }
    return { ok: true };
}
