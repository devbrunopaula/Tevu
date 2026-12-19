'use server';

import { signedAvatarUrls } from '@/lib/communication/avatars';
import { requireCommunicationAccess } from '@/lib/communication/access';
import { chatMessageView, formatChatClock, type ChatContactView, type ChatViewer } from '@/lib/chat/view';
import { splitPersonName } from '@/lib/mailbox/content';
import { createClient } from '@/lib/supabase/server';

export type ChatPayload = {
    viewer: ChatViewer;
    contacts: ChatContactView[];
    tenantId: string;
};

type MemberRow = { user_id: string; full_name: string | null; email: string | null; avatar_path?: string | null };

type ConversationRow = { id: string; type: string; title: string | null; last_message_at: string | null };

type ParticipantRow = { conversation_id: string; user_id: string };

type MessageRow = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string; deleted_at: string | null };

export async function loadChat(): Promise<ChatPayload | null> {
    const gate = await requireCommunicationAccess('/apps/chat');
    if (!gate.ok) {
        return null;
    }
    const supabase = createClient();
    const { access } = gate;
    const [directory, conversationsResult, participantsResult, messagesResult] = await Promise.all([
        supabase.rpc('list_tenant_members', { p_tenant_id: access.tenantId }),
        supabase.from('chat_conversations').select('id, type, title, last_message_at').eq('tenant_id', access.tenantId),
        supabase.from('chat_participants').select('conversation_id, user_id').eq('tenant_id', access.tenantId),
        supabase.from('chat_messages').select('id, conversation_id, sender_id, body, created_at, deleted_at').eq('tenant_id', access.tenantId).order('created_at', { ascending: true }),
    ]);
    if (directory.error || conversationsResult.error || participantsResult.error || messagesResult.error) {
        return { viewer: viewerFrom(access, ''), contacts: [], tenantId: access.tenantId };
    }

    const directoryRows = (directory.data ?? []) as MemberRow[];
    const members = directoryRows.filter((member) => member.user_id !== access.userId);
    const avatars = await signedAvatarUrls(directoryRows.map((member) => ({ userId: member.user_id, avatarPath: member.avatar_path })));
    const conversations = (conversationsResult.data ?? []) as ConversationRow[];
    const participants = (participantsResult.data ?? []) as ParticipantRow[];
    const messages = ((messagesResult.data ?? []) as MessageRow[]).filter((message) => !message.deleted_at);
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
            path: avatars.get(member.user_id) ?? '',
            time: last ? formatChatClock(last.created_at) : '',
            preview: last?.body ?? 'Start a conversation',
            messages: thread.map((message) =>
                chatMessageView({
                    mine: message.sender_id === access.userId,
                    contactKey: member.user_id,
                    callerId: access.userId,
                    body: message.body,
                    createdAt: message.created_at,
                }),
            ),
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
            path: '',
            time: last ? formatChatClock(last.created_at) : '',
            preview: last?.body ?? 'Group chat',
            messages: thread.map((message) =>
                chatMessageView({
                    mine: message.sender_id === access.userId,
                    contactKey: conversation.id,
                    callerId: access.userId,
                    body: message.body,
                    createdAt: message.created_at,
                }),
            ),
            active: false,
            group: true,
        });
    }

    contacts.sort((left, right) => {
        const leftTime = left.time ? 1 : 0;
        const rightTime = right.time ? 1 : 0;
        if (leftTime !== rightTime) {
            return rightTime - leftTime;
        }
        return left.name.localeCompare(right.name);
    });

    return { viewer: viewerFrom(access, avatars.get(access.userId) ?? ''), contacts, tenantId: access.tenantId };
}

function displayName(member: MemberRow): string {
    const name = splitPersonName(member.full_name, member.email);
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

export async function sendChatMessage(input: { conversationId?: string | null; otherUserId?: string | null; body: string }): Promise<{ ok: true } | { ok: false; error: string }> {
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
    const inserted = await supabase.from('chat_messages').insert({
        tenant_id: gate.access.tenantId,
        conversation_id: conversationId,
        sender_id: gate.access.userId,
        body,
    });
    if (inserted.error) {
        return { ok: false, error: 'Could not send that message.' };
    }
    const latest = await supabase
        .from('chat_messages')
        .select('id')
        .eq('tenant_id', gate.access.tenantId)
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
    if (latest.data && typeof (latest.data as { id?: string }).id === 'string') {
        await supabase.from('chat_read_state').upsert(
            {
                tenant_id: gate.access.tenantId,
                conversation_id: conversationId,
                user_id: gate.access.userId,
                last_read_message_id: (latest.data as { id: string }).id,
                last_read_at: new Date().toISOString(),
            },
            { onConflict: 'conversation_id,user_id' },
        );
    }
    return { ok: true };
}
