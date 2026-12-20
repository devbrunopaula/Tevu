'use server';

import { signedAvatarUrls } from '@/lib/communication/avatars';
import { requireCommunicationAccess } from '@/lib/communication/access';
import { countUnreadMessages, sortChatContacts } from '@/lib/chat/live';
import { isAllowedChatReaction, mergeMessagesWithReactions, reactionRowIndexFromDbRows, reactionsFromDbRows, type ChatReactionRow } from '@/lib/chat/reactions';
import { chatReadStateRow, chatReadWriteForMark } from '@/lib/chat/receipts';
import { chatMessageView, type ChatContactView, type ChatViewer } from '@/lib/chat/view';
import { isUuid } from '@/lib/loads/files';
import { recipientIdsForChat } from '@/lib/push/payload';
import { sendChatPush } from '@/lib/push/send-chat-push';
import { communicationDisplayName } from '@/lib/communication/display-name';
import { splitPersonName } from '@/lib/mailbox/content';
import { createClient } from '@/lib/supabase/server';

export type ChatPayload = {
    viewer: ChatViewer;
    contacts: ChatContactView[];
    tenantId: string;
    /** Reaction row ids for resolving RLS-truncated Realtime DELETE payloads (`old: { id }` only). */
    reactionRowsById: Record<string, ChatReactionRow>;
};

type MemberRow = { user_id: string; full_name: string | null; email: string | null; avatar_path?: string | null; role?: string | null };

type ConversationRow = { id: string; type: string; title: string | null; last_message_at: string | null };

type ParticipantRow = { conversation_id: string; user_id: string };

type MessageRow = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string; deleted_at: string | null };

type ReadRow = { conversation_id: string; last_read_at: string | null; marked_unread: boolean | null };

type PeerReadRow = { conversation_id: string; last_read_at: string | null };

export async function loadChat(): Promise<ChatPayload | null> {
    const gate = await requireCommunicationAccess('/apps/chat');
    if (!gate.ok) {
        return null;
    }
    const supabase = createClient();
    const { access } = gate;
    const directoryPromise = supabase.rpc('list_tenant_members', { p_tenant_id: access.tenantId });
    const avatarsPromise = directoryPromise.then((directory) => {
        if (directory.error) {
            return new Map<string, string>();
        }
        return signedAvatarUrls(((directory.data ?? []) as MemberRow[]).map((member) => ({ userId: member.user_id, avatarPath: member.avatar_path })));
    });
    const [directory, avatars, conversationsResult, participantsResult, messagesResult, reactionsResult, readResult, peerReadResult] = await Promise.all([
        directoryPromise,
        avatarsPromise,
        supabase.from('chat_conversations').select('id, type, title, last_message_at').eq('tenant_id', access.tenantId),
        supabase.from('chat_participants').select('conversation_id, user_id').eq('tenant_id', access.tenantId),
        supabase.from('chat_messages').select('id, conversation_id, sender_id, body, created_at, deleted_at').eq('tenant_id', access.tenantId).order('created_at', { ascending: true }),
        supabase.from('chat_message_reactions').select('id, message_id, user_id, emoji').eq('tenant_id', access.tenantId),
        supabase.from('chat_read_state').select('conversation_id, last_read_at, marked_unread').eq('tenant_id', access.tenantId).eq('user_id', access.userId),
        supabase.from('chat_read_state').select('conversation_id, last_read_at').eq('tenant_id', access.tenantId).eq('peer_user_id', access.userId),
    ]);
    if (directory.error || conversationsResult.error || participantsResult.error || messagesResult.error) {
        return { viewer: viewerFrom(access, ''), contacts: [], tenantId: access.tenantId, reactionRowsById: {} };
    }

    const directoryRows = (directory.data ?? []) as MemberRow[];
    const members = directoryRows.filter((member) => member.user_id !== access.userId);
    const conversations = (conversationsResult.data ?? []) as ConversationRow[];
    const participants = (participantsResult.data ?? []) as ParticipantRow[];
    const messages = ((messagesResult.data ?? []) as MessageRow[]).filter((message) => !message.deleted_at);
    const reactionDbRows = reactionsResult.error ? [] : ((reactionsResult.data ?? []) as { id: string; message_id: string; user_id: string; emoji: string }[]);
    const reactionRows = reactionsFromDbRows(reactionDbRows);
    const reactionRowsById = Object.fromEntries(reactionRowIndexFromDbRows(reactionDbRows));
    const readByConversation = new Map<string, string | null>();
    const markedUnreadByConversation = new Map<string, boolean>();
    if (!readResult.error) {
        for (const row of (readResult.data ?? []) as ReadRow[]) {
            readByConversation.set(row.conversation_id, row.last_read_at);
            markedUnreadByConversation.set(row.conversation_id, row.marked_unread === true);
        }
    }
    const peerReadByConversation = new Map<string, string | null>();
    if (!peerReadResult.error) {
        for (const row of (peerReadResult.data ?? []) as PeerReadRow[]) {
            peerReadByConversation.set(row.conversation_id, row.last_read_at);
        }
    }
    const byConversation = new Map<string, ParticipantRow[]>();
    for (const participant of participants) {
        const list = byConversation.get(participant.conversation_id) ?? [];
        list.push(participant);
        byConversation.set(participant.conversation_id, list);
    }
    const messagesByConversation = new Map<string, MessageRow[]>();
    for (const message of messages) {
        const list = messagesByConversation.get(message.conversation_id) ?? [];
        list.push(message);
        messagesByConversation.set(message.conversation_id, list);
    }

    const directByUser = new Map<string, ConversationRow>();
    for (const conversation of conversations) {
        if (conversation.type !== 'direct') {
            continue;
        }
        const people = byConversation.get(conversation.id) ?? [];
        const other = people.find((person) => person.user_id !== access.userId);
        if (other) {
            directByUser.set(other.user_id, conversation);
        }
    }

    const contacts: ChatContactView[] = members.map((member) => {
        const conversation = directByUser.get(member.user_id) ?? null;
        const thread = conversation ? (messagesByConversation.get(conversation.id) ?? []) : [];
        const name = displayName(member);
        const last = thread[thread.length - 1];
        return {
            userId: member.user_id,
            conversationId: conversation?.id ?? null,
            name,
            email: member.email?.trim().toLowerCase() ?? '',
            role: (member.role ?? '').trim().toLowerCase(),
            path: avatars.get(member.user_id) ?? '',
            lastMessageAt: last?.created_at ?? '',
            preview: last?.body ?? 'Start a conversation',
            messages: mergeMessagesWithReactions(
                thread.map((message) =>
                    chatMessageView({
                        id: message.id,
                        mine: message.sender_id === access.userId,
                        contactKey: member.user_id,
                        callerId: access.userId,
                        body: message.body,
                        createdAt: message.created_at,
                    }),
                ),
                reactionRows,
                access.userId,
            ),
            unreadCount: unreadFor(thread, access.userId, conversation?.id ?? null, readResult.error ? 'failed' : readByConversation),
            markedUnread: conversation ? markedUnreadByConversation.get(conversation.id) === true : false,
            peerLastReadAt: conversation ? (peerReadByConversation.get(conversation.id) ?? null) : null,
            active: false,
            group: false,
        };
    });

    for (const conversation of conversations) {
        if (conversation.type !== 'group') {
            continue;
        }
        const thread = messagesByConversation.get(conversation.id) ?? [];
        const last = thread[thread.length - 1];
        contacts.push({
            userId: conversation.id,
            conversationId: conversation.id,
            name: conversation.title?.trim() || 'Group',
            email: '',
            role: '',
            path: '',
            lastMessageAt: last?.created_at ?? '',
            preview: last?.body ?? 'Group chat',
            messages: mergeMessagesWithReactions(
                thread.map((message) =>
                    chatMessageView({
                        id: message.id,
                        mine: message.sender_id === access.userId,
                        contactKey: conversation.id,
                        callerId: access.userId,
                        body: message.body,
                        createdAt: message.created_at,
                    }),
                ),
                reactionRows,
                access.userId,
            ),
            unreadCount: unreadFor(thread, access.userId, conversation.id, readResult.error ? 'failed' : readByConversation),
            markedUnread: markedUnreadByConversation.get(conversation.id) === true,
            peerLastReadAt: null,
            active: false,
            group: true,
        });
    }

    return { viewer: viewerFrom(access, avatars.get(access.userId) ?? ''), contacts: sortChatContacts(contacts), tenantId: access.tenantId, reactionRowsById };
}

function unreadFor(thread: MessageRow[], viewerId: string, conversationId: string | null, read: Map<string, string | null> | 'failed'): number {
    if (!conversationId || read === 'failed') {
        return 0;
    }
    const cursor = read.has(conversationId) ? (read.get(conversationId) ?? null) : null;
    return countUnreadMessages(
        thread.map((message) => ({ senderId: message.sender_id, createdAt: message.created_at })),
        viewerId,
        cursor,
    );
}

function displayName(member: MemberRow): string {
    const preferred = communicationDisplayName(null, member.full_name, member.email);
    const name = splitPersonName(preferred, member.email);
    return `${name.firstName} ${name.lastName}`.trim();
}

function viewerFrom(access: { userId: string; account: { name: string; roleLabel: string } }, avatarUrl: string): ChatViewer {
    return {
        id: access.userId,
        name: access.account.name,
        path: avatarUrl,
        designation: access.account.roleLabel,
    };
}

export async function sendChatMessage(input: {
    conversationId?: string | null;
    otherUserId?: string | null;
    body: string;
}): Promise<{ ok: true; message: { id: string; conversationId: string; createdAt: string } } | { ok: false; error: string }> {
    const gate = await requireCommunicationAccess('/apps/chat');
    if (!gate.ok) {
        return gate;
    }
    const body = input.body.trim();
    if (!body || body.length > 4000) {
        return { ok: false, error: 'Write a message first.' };
    }
    const supabase = createClient();
    let conversationId = input.conversationId?.trim() || '';
    if (!conversationId) {
        const otherUserId = input.otherUserId?.trim() || '';
        if (!otherUserId) {
            return { ok: false, error: 'Choose someone to message.' };
        }
        const opened = await supabase.rpc('ensure_direct_conversation', { p_tenant_id: gate.access.tenantId, p_other_user_id: otherUserId });
        if (opened.error || typeof opened.data !== 'string') {
            return { ok: false, error: 'That person is not in this carrier.' };
        }
        conversationId = opened.data;
    }
    const inserted = await supabase
        .from('chat_messages')
        .insert({
            tenant_id: gate.access.tenantId,
            conversation_id: conversationId,
            sender_id: gate.access.userId,
            body,
        })
        .select('id, created_at, conversation_id')
        .single();
    if (inserted.error || !inserted.data) {
        return { ok: false, error: 'Could not send that message.' };
    }
    // notify_chat_message (SECURITY DEFINER, same pattern as notify_mail_inbox)
    // inserts one public.notifications row per other participant. Authenticated
    // clients cannot insert notifications themselves.
    const row = inserted.data as { id: string; created_at: string; conversation_id: string };
    const otherUserId = input.otherUserId?.trim() || '';
    await supabase.from('chat_read_state').upsert(
        chatReadStateRow({
            kind: 'read',
            tenantId: gate.access.tenantId,
            conversationId,
            userId: gate.access.userId,
            peerUserId: isUuid(otherUserId) ? otherUserId : null,
            lastReadMessageId: row.id,
            lastReadAt: new Date().toISOString(),
        }),
        { onConflict: 'conversation_id,user_id' },
    );
    const participants = await supabase.from('chat_participants').select('user_id').eq('tenant_id', gate.access.tenantId).eq('conversation_id', conversationId);
    const participantIds = participants.error ? [] : ((participants.data ?? []) as { user_id: string }[]).map((person) => person.user_id);
    await sendChatPush({
        tenantId: gate.access.tenantId,
        senderId: gate.access.userId,
        senderName: gate.access.account.name,
        recipientIds: recipientIdsForChat({
            participantIds,
            senderId: gate.access.userId,
            otherUserId: isUuid(otherUserId) ? otherUserId : null,
        }),
        messageId: row.id,
        body,
    });
    return { ok: true, message: { id: row.id, conversationId: row.conversation_id, createdAt: row.created_at } };
}

export async function markChatRead(conversationId: string, peerUserId?: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
    const gate = await requireCommunicationAccess('/apps/chat');
    if (!gate.ok) {
        return gate;
    }
    if (!isUuid(conversationId)) {
        return { ok: false, error: 'That conversation is not in this carrier.' };
    }
    const supabase = createClient();
    const peer = peerUserId?.trim() || '';
    const [existing, incoming, latest] = await Promise.all([
        supabase.from('chat_read_state').select('last_read_at').eq('tenant_id', gate.access.tenantId).eq('conversation_id', conversationId).eq('user_id', gate.access.userId).maybeSingle(),
        supabase.from('chat_messages').select('created_at').eq('tenant_id', gate.access.tenantId).eq('conversation_id', conversationId).neq('sender_id', gate.access.userId).is('deleted_at', null),
        supabase
            .from('chat_messages')
            .select('id')
            .eq('tenant_id', gate.access.tenantId)
            .eq('conversation_id', conversationId)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
    ]);
    if (existing.error || incoming.error || latest.error) {
        return { ok: false, error: 'Could not update that conversation.' };
    }
    const cursor = (existing.data ?? null) as { last_read_at: string | null } | null;
    const incomingRows = (incoming.data ?? []) as { created_at: string }[];
    const latestRow = (latest.data ?? null) as { id: string } | null;
    const saved = await supabase.from('chat_read_state').upsert(
        chatReadStateRow(
            chatReadWriteForMark({
                tenantId: gate.access.tenantId,
                conversationId,
                userId: gate.access.userId,
                peerUserId: isUuid(peer) ? peer : null,
                lastReadAt: cursor?.last_read_at ?? null,
                incomingCreatedAt: incomingRows.map((row) => row.created_at),
                latestMessageId: latestRow?.id ?? null,
                now: new Date().toISOString(),
            }),
        ),
        { onConflict: 'conversation_id,user_id' },
    );
    if (saved.error) {
        return { ok: false, error: 'Could not update that conversation.' };
    }
    return { ok: true };
}

export async function markChatUnread(input: { conversationId?: string | null; otherUserId?: string | null }): Promise<{ ok: true; conversationId: string } | { ok: false; error: string }> {
    const gate = await requireCommunicationAccess('/apps/chat');
    if (!gate.ok) {
        return gate;
    }
    const supabase = createClient();
    let conversationId = input.conversationId?.trim() || '';
    const otherUserId = input.otherUserId?.trim() || '';
    if (!conversationId) {
        if (!isUuid(otherUserId)) {
            return { ok: false, error: 'That conversation is not in this carrier.' };
        }
        const opened = await supabase.rpc('ensure_direct_conversation', {
            p_tenant_id: gate.access.tenantId,
            p_other_user_id: otherUserId,
        });
        if (opened.error || typeof opened.data !== 'string') {
            return { ok: false, error: 'That person is not in this carrier.' };
        }
        conversationId = opened.data;
    } else if (!isUuid(conversationId)) {
        return { ok: false, error: 'That conversation is not in this carrier.' };
    }
    const saved = await supabase.from('chat_read_state').upsert(
        chatReadStateRow({
            kind: 'unread',
            tenantId: gate.access.tenantId,
            conversationId,
            userId: gate.access.userId,
            peerUserId: isUuid(otherUserId) ? otherUserId : null,
        }),
        { onConflict: 'conversation_id,user_id' },
    );
    if (saved.error) {
        return { ok: false, error: 'Could not update that conversation.' };
    }
    return { ok: true, conversationId };
}

export async function toggleChatReaction(input: { messageId: string; emoji: string }): Promise<{ ok: true; added: boolean } | { ok: false; error: string }> {
    const gate = await requireCommunicationAccess('/apps/chat');
    if (!gate.ok) {
        return gate;
    }
    const messageId = input.messageId.trim();
    const emoji = input.emoji.trim();
    if (!isUuid(messageId)) {
        return { ok: false, error: 'That message is not in this carrier.' };
    }
    if (!isAllowedChatReaction(emoji)) {
        return { ok: false, error: 'That reaction is not available.' };
    }
    const supabase = createClient();
    const message = await supabase
        .from('chat_messages')
        .select('id, conversation_id, sender_id')
        .eq('tenant_id', gate.access.tenantId)
        .eq('id', messageId)
        .is('deleted_at', null)
        .maybeSingle();
    if (message.error || !message.data) {
        return { ok: false, error: 'That message is not in this carrier.' };
    }
    if (message.data.sender_id === gate.access.userId) {
        return { ok: false, error: 'You cannot react to your own message.' };
    }
    const existing = await supabase
        .from('chat_message_reactions')
        .select('id')
        .eq('tenant_id', gate.access.tenantId)
        .eq('message_id', messageId)
        .eq('user_id', gate.access.userId)
        .eq('emoji', emoji)
        .maybeSingle();
    if (existing.error) {
        return { ok: false, error: 'Could not update that reaction.' };
    }
    if (existing.data) {
        const removed = await supabase.from('chat_message_reactions').delete().eq('tenant_id', gate.access.tenantId).eq('message_id', messageId).eq('user_id', gate.access.userId).eq('emoji', emoji);
        if (removed.error) {
            return { ok: false, error: 'Could not update that reaction.' };
        }
        return { ok: true, added: false };
    }
    const inserted = await supabase.from('chat_message_reactions').insert({
        tenant_id: gate.access.tenantId,
        message_id: messageId,
        user_id: gate.access.userId,
        emoji,
    });
    if (inserted.error) {
        return { ok: false, error: 'Could not update that reaction.' };
    }
    // notify_chat_message_reaction (SECURITY DEFINER trigger on chat_message_reactions)
    // inserts a type=system bell row for the message author when someone else reacts.
    return { ok: true, added: true };
}
