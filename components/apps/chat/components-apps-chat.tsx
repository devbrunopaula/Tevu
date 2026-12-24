'use client';
import Dropdown from '@/components/dropdown';
import IconBell from '@/components/icon/icon-bell';
import IconCamera from '@/components/icon/icon-camera';
import IconCopy from '@/components/icon/icon-copy';
import IconDownload from '@/components/icon/icon-download';
import IconHelpCircle from '@/components/icon/icon-help-circle';
import IconHorizontalDots from '@/components/icon/icon-horizontal-dots';
import IconArrowLeft from '@/components/icon/icon-arrow-left';
import IconLogin from '@/components/icon/icon-login';
import IconMessage from '@/components/icon/icon-message';
import IconMessagesDot from '@/components/icon/icon-messages-dot';
import IconMoodSmile from '@/components/icon/icon-mood-smile';
import IconPhone from '@/components/icon/icon-phone';
import IconPhoneCall from '@/components/icon/icon-phone-call';
import IconPlus from '@/components/icon/icon-plus';
import IconSearch from '@/components/icon/icon-search';
import IconSettings from '@/components/icon/icon-settings';
import IconShare from '@/components/icon/icon-share';
import IconTrashLines from '@/components/icon/icon-trash-lines';
import IconUserPlus from '@/components/icon/icon-user-plus';
import IconVideo from '@/components/icon/icon-video';
import PerfectScrollbar from 'react-perfect-scrollbar';
import { IRootState } from '@/store';
import { loadChat, markChatRead, markChatUnread, sendChatMessage, toggleChatReaction } from '@/app/(defaults)/apps/chat/actions';
import { toast } from '@/lib/ui/toast';
import { ChatComposerEmojiPicker } from '@/components/apps/chat/chat-composer-emoji-picker';
import {
    ChatReactionBadge,
    ChatReactionPickerModal,
    ChatReactionTriggerButton,
    mineEmojiMap,
    useMessageReactionTriggers,
    type ReactionPickerAnchor,
} from '@/components/apps/chat/chat-reaction-ui';
import { insertEmojiAtCursor } from '@/lib/chat/composer-emoji';
import { attachCommunicationRealtime } from '@/lib/communication/realtime';
import { measureReactionPickerMinLeft } from '@/lib/chat/reaction-picker-position';
import {
    applyReactionToggleLocal,
    applyReactionRealtime,
    CHAT_REACTION_LONG_PRESS_MS,
    reactionChangeFromRealtime,
    reactionDeleteIdFromRealtime,
    removeReactionRowFromIndex,
    resolveReactionRemoveFromId,
    type ChatReactionRow,
} from '@/lib/chat/reactions';
import { appendOptimisticMessage, applyIncomingChatMessage, chatInsertFromRealtime, confirmSentMessage, preserveChatAvatars, removePendingMessage } from '@/lib/chat/live';
import {
    CHAT_SPLIT_MIN_WIDTH_PX,
    chatContactSidebarClass,
    chatThreadPaneClass,
    hasChatDeepLinkParams,
    isChatWideLayout,
    shouldAutoSelectFirstConversation,
} from '@/lib/chat/entry-navigation';
import { chatDeepLink } from '@/lib/chat/deep-link';
import { filterChatSidebarList, type ChatSidebarPanel } from '@/lib/chat/sidebar-panel';
import { applyChatReadMark, applyOwnChatRead, applyPeerReadReceipt, attachChatReadReceipts, attachOwnChatRead, conversationPreviewCheck, deliveryCheckLabel, isChatUnread, readReceiptForMessage, shouldAutoMarkRead, type DeliveryCheck } from '@/lib/chat/receipts';
import { isLatestOutgoingMessage, shouldEngageTimestampSwipe, swipeOffsetFromDelta } from '@/lib/chat/timestamp-swipe';
import OnlineStatusDot from '@/components/presence/online-dot';
import { useIsOnline } from '@/components/presence/online-provider';
import { ChatMessagePaneSkeleton, ChatThreadRowsSkeleton } from '@/components/layouts/route-skeletons';
import { AVATAR_UPDATED_EVENT, chooseAvatarUrl, readAvatarUpdatedDetail, readStagedAvatar } from '@/lib/account/avatar-sync';
import ChatNewMessageModal from '@/components/apps/chat/chat-new-message-modal';
import { ChatPersonAvatar, ChatViewerAvatar } from '@/components/apps/chat/chat-avatar';
import { emptyChatViewer, formatChatClock, nextViewerPath, type ChatContactView, type ChatMessageView, type ChatViewer } from '@/lib/chat/view';
import { resolveChatContact, shouldApplyChatDeepLink } from '@/lib/notifications/envelope-link';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import Swal from 'sweetalert2';

const READ_BLUE = '#53BDEB';
const TICK_GRAY = '#8696A0';

/** Below the app header (z-40); above chat list/drawer chrome within .chat-app. */
const CHAT_DROPDOWN_POPPER_CLASS = 'z-30';

function ChatDeliveryChecks({ state }: { state: DeliveryCheck }) {
    const read = state === 'read';
    const label = read ? 'Read' : state === 'sending' ? 'Sending' : 'Delivered';
    return (
        <span
            data-read-receipt={state}
            role="img"
            aria-label={label}
            title={label}
            className={`inline-flex shrink-0 items-center ${read ? '' : 'text-white-dark'}`}
            style={{ color: read ? READ_BLUE : TICK_GRAY }}
        >
            {state === 'sending' ? (
                <svg viewBox="0 0 12 11" width="14" height="11" aria-hidden="true">
                    <path fill="currentColor" d="M10.8.9 4.1 8.2 1.2 5.3.3 6.2l3.9 3.9L11.8 1.7z" />
                </svg>
            ) : (
                <svg viewBox="0 0 16 15" width="16" height="15" aria-hidden="true">
                    <path
                        fill="currentColor"
                        d="M15.01 3.316l-.478-.372a.365.365 0 0 0-.51.063L8.666 9.879a.32.32 0 0 1-.484.033l-.358-.325a.319.319 0 0 0-.484.032l-.378.483a.418.418 0 0 0 .036.541l1.32 1.266c.143.14.361.125.484-.033l6.272-8.048a.366.366 0 0 0-.064-.512zm-4.1 0l-.478-.372a.365.365 0 0 0-.51.063L4.566 9.879a.32.32 0 0 1-.484.033L1.891 7.769a.366.366 0 0 0-.515.006l-.423.433a.364.364 0 0 0 .006.514l3.258 3.185c.143.14.361.125.484-.033l6.272-8.048a.365.365 0 0 0-.063-.51z"
                    />
                </svg>
            )}
        </span>
    );
}

function ChatComposerMicIcon() {
    return (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true" className="text-white-dark">
            <rect x="9" y="3" width="6" height="10" rx="3" stroke="currentColor" strokeWidth="2" />
            <path d="M5 11a7 7 0 0 0 14 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path d="M12 18v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path d="M8 21h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
    );
}

function ChatComposerSendArrowIcon() {
    return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
            <path d="M12 19V5" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M7 10l5-5 5 5" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function ChatMessageBubbleTail({ outgoing }: { outgoing: boolean }) {
    if (outgoing) {
        return (
            <svg
                data-chat-message-bubble-tail="outgoing"
                className="pointer-events-none absolute bottom-0 text-primary ltr:-right-[6px] rtl:-left-[6px] rtl:-scale-x-100"
                width="11"
                height="14"
                viewBox="0 0 11 14"
                aria-hidden="true"
            >
                <path fill="currentColor" d="M0 0v14h11c-2.6-1.2-5.4-4.2-7.2-8.2C2.3 2.5 1.1 0.8 0 0z" />
            </svg>
        );
    }
    return (
        <svg
            data-chat-message-bubble-tail="incoming"
            className="pointer-events-none absolute bottom-0 text-[#e6e8ec] dark:text-gray-800 ltr:-left-[6px] rtl:-right-[6px] rtl:-scale-x-100"
            width="11"
            height="14"
            viewBox="0 0 11 14"
            aria-hidden="true"
        >
            <path fill="currentColor" d="M11 0v14H0c2.6-1.2 5.4-4.2 7.2-8.2C8.7 2.5 9.9 0.8 11 0z" />
        </svg>
    );
}

function ChatDeepLink({
    ready,
    contacts,
    onOpen,
}: {
    ready: boolean;
    contacts: ChatContactView[];
    onOpen: (userId: string, messageId: string | null) => void;
}) {
    const params = useSearchParams();
    const router = useRouter();
    const consumed = useRef<string | null>(null);
    const onOpenRef = useRef(onOpen);
    onOpenRef.current = onOpen;
    const contactId = params.get('contact');
    const messageId = params.get('message');

    useEffect(() => {
        const key = shouldApplyChatDeepLink({ contactId, messageId, consumedKey: consumed.current });
        if (!contactId && !messageId) {
            consumed.current = null;
        }
        if (!key || !ready) {
            return;
        }
        const target = resolveChatContact(
            contacts.map((contact) => ({
                userId: contact.userId,
                conversationId: contact.conversationId,
                messageIds: contact.messages.map((message) => message.id),
            })),
            { contactId, messageId },
        );
        if (!target) {
            return;
        }
        consumed.current = key;
        onOpenRef.current(target.userId, target.messageId);
        router.replace('/apps/chat', { scroll: false });
    }, [contactId, messageId, contacts, ready, router]);

    return null;
}

type ComponentsAppsChatProps = {
    initialViewer?: ChatViewer;
};

const ComponentsAppsChat = ({ initialViewer }: ComponentsAppsChatProps) => {
    const isRtl = useSelector((state: IRootState) => state.themeConfig.rtlClass) === 'rtl';
    const isDark = useSelector((state: IRootState) => state.themeConfig.theme === 'dark' || state.themeConfig.isDarkMode);

    const [searchUser, setSearchUser] = useState('');
    const [isShowUserChat, setIsShowUserChat] = useState(false);
    const [openUserId, setOpenUserId] = useState<string | null>(null);
    const [textMessage, setTextMessage] = useState('');
    const [viewer, setViewer] = useState<ChatViewer>(initialViewer ?? emptyChatViewer());
    const [contacts, setContacts] = useState<ChatContactView[]>([]);
    const [tenantId, setTenantId] = useState<string | null>(null);
    const [filteredItems, setFilteredItems] = useState<ChatContactView[]>([]);
    const [readMenuFor, setReadMenuFor] = useState<string | null>(null);
    const [threadsReady, setThreadsReady] = useState(false);
    const [newMessageOpen, setNewMessageOpen] = useState(false);
    const [sidebarPanel, setSidebarPanel] = useState<ChatSidebarPanel>('chats');
    const isOnline = useIsOnline();
    const openUserIdRef = useRef<string | null>(null);
    const openConversationRef = useRef<string | null>(null);
    const contactsRef = useRef<ChatContactView[]>([]);
    const heldUnreadRef = useRef<Set<string>>(new Set());
    const selectUserRef = useRef<(user: ChatContactView) => void>(() => undefined);
    const pinnedMessageRef = useRef<string | null>(null);
    const scrollKeyRef = useRef<string | null>(null);
    const refreshChatRef = useRef<() => Promise<void>>(async () => undefined);
    const refreshGuardRef = useRef<{ lastAt: number; timer: ReturnType<typeof setTimeout> | null }>({ lastAt: 0, timer: null });
    const reactionRowsByIdRef = useRef<Map<string, ChatReactionRow>>(new Map());
    const [focusMessageId, setFocusMessageId] = useState<string | null>(null);
    const [deepLinkMounted, setDeepLinkMounted] = useState(false);
    const [isWideLayout, setIsWideLayout] = useState(false);
    const [awaitingDeepLink, setAwaitingDeepLink] = useState(() => {
        if (typeof window === 'undefined') {
            return false;
        }
        const { contactId, messageId } = chatDeepLink(window.location.search);
        return hasChatDeepLinkParams(contactId, messageId);
    });
    const [reactionPicker, setReactionPicker] = useState<ReactionPickerAnchor | null>(null);
    const [hoverReactionFor, setHoverReactionFor] = useState<string | null>(null);
    const [composerEmojiOpen, setComposerEmojiOpen] = useState(false);
    const messageInputRef = useRef<HTMLInputElement>(null);
    const composerEmojiToggleRef = useRef<HTMLButtonElement>(null);

    const openReactionPicker = (messageId: string, rect: DOMRect, expanded = false) => {
        const minLeft = typeof document !== 'undefined' ? measureReactionPickerMinLeft(document) : 8;
        setReactionPicker({ messageId, rect, expanded, minLeft });
    };

    const closeReactionPicker = () => setReactionPicker(null);

    const { bindBubble, clearLongPress } = useMessageReactionTriggers({
        disabled: !isShowUserChat,
        onOpen: (messageId, rect) => openReactionPicker(messageId, rect, false),
    });

    const [timestampSwipePx, setTimestampSwipePx] = useState(0);
    const [timestampSwipeAnimating, setTimestampSwipeAnimating] = useState(false);
    const timestampSwipeTouchRef = useRef<{ startX: number; startY: number; dragging: boolean } | null>(null);

    const resetTimestampSwipe = () => {
        timestampSwipeTouchRef.current = null;
        setTimestampSwipeAnimating(true);
        setTimestampSwipePx(0);
    };

    const onTimestampSwipeTouchStart = (event: React.TouchEvent) => {
        const touch = event.touches[0];
        if (!touch) {
            return;
        }
        timestampSwipeTouchRef.current = { startX: touch.clientX, startY: touch.clientY, dragging: false };
        setTimestampSwipeAnimating(false);
    };

    const onTimestampSwipeTouchMove = (event: React.TouchEvent) => {
        const touch = event.touches[0];
        const state = timestampSwipeTouchRef.current;
        if (!touch || !state) {
            return;
        }
        const dx = touch.clientX - state.startX;
        const dy = touch.clientY - state.startY;
        if (!state.dragging) {
            if (!shouldEngageTimestampSwipe(dx, dy)) {
                return;
            }
            state.dragging = true;
            clearLongPress();
        }
        if (event.cancelable) {
            event.preventDefault();
        }
        setTimestampSwipePx(swipeOffsetFromDelta(dx));
    };

    const refreshChat = async () => {
        try {
            const next = await loadChat();
            if (!next) {
                return;
            }
            setViewer((current) => {
                const resolved = chooseAvatarUrl(next.viewer.path, readStagedAvatar()) ?? '';
                return { ...next.viewer, path: nextViewerPath(current, resolved) };
            });
            setContacts((current) => preserveChatAvatars(current, next.contacts));
            setTenantId(next.tenantId);
            reactionRowsByIdRef.current = new Map(Object.entries(next.reactionRowsById));
        } finally {
            setThreadsReady(true);
        }
    };
    refreshChatRef.current = refreshChat;

    useEffect(() => {
        void refreshChat();
    }, []);

    useEffect(() => {
        setDeepLinkMounted(true);
        const media = window.matchMedia(`(min-width: ${CHAT_SPLIT_MIN_WIDTH_PX}px)`);
        const syncLayout = () => setIsWideLayout(isChatWideLayout(window.innerWidth));
        syncLayout();
        media.addEventListener('change', syncLayout);
        window.addEventListener('resize', syncLayout);
        const onAvatarUpdated = (event: Event) => {
            const detail = readAvatarUpdatedDetail((event as CustomEvent<unknown>).detail);
            if (!detail) {
                return;
            }
            setViewer((current) => ({ ...current, path: detail.url ?? '' }));
        };
        window.addEventListener(AVATAR_UPDATED_EVENT, onAvatarUpdated);
        return () => {
            window.removeEventListener(AVATAR_UPDATED_EVENT, onAvatarUpdated);
            media.removeEventListener('change', syncLayout);
            window.removeEventListener('resize', syncLayout);
        };
    }, []);

    useEffect(() => {
        if (!viewer.id || !tenantId) {
            return;
        }
        const scheduleRefreshChat = () => {
            const guard = refreshGuardRef.current;
            const now = Date.now();
            const minGapMs = 400;
            if (now - guard.lastAt >= minGapMs) {
                guard.lastAt = now;
                void refreshChatRef.current();
                return;
            }
            if (guard.timer) {
                return;
            }
            guard.timer = setTimeout(() => {
                guard.timer = null;
                guard.lastAt = Date.now();
                void refreshChatRef.current();
            }, minGapMs);
        };
        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                scheduleRefreshChat();
            }
        };
        const detachRealtime = attachCommunicationRealtime({
            supabase: createBrowserSupabaseClient(),
            userId: viewer.id,
            tenantId,
            onStatus: (status) => {
                if (status === 'SUBSCRIBED') {
                    scheduleRefreshChat();
                }
            },
            onChange: (payload) => {
                if (payload.table === 'chat_message_reactions' && payload.eventType === 'DELETE') {
                    let reactionChange = reactionChangeFromRealtime(payload);
                    if (!reactionChange) {
                        const reactionId = reactionDeleteIdFromRealtime(payload);
                        if (reactionId) {
                            const resolved = resolveReactionRemoveFromId(reactionRowsByIdRef.current, reactionId);
                            if (resolved) {
                                reactionChange = resolved;
                                reactionRowsByIdRef.current.delete(reactionId);
                            }
                        }
                    } else if (reactionChange.kind === 'remove') {
                        removeReactionRowFromIndex(reactionRowsByIdRef.current, reactionChange.row);
                    }
                    if (reactionChange) {
                        setContacts((current) => applyReactionRealtime(current, viewer.id, reactionChange));
                    }
                    scheduleRefreshChat();
                    return;
                }
                const reactionChange = reactionChangeFromRealtime(payload);
                if (reactionChange) {
                    if (reactionChange.kind === 'upsert' && reactionChange.id) {
                        reactionRowsByIdRef.current.set(reactionChange.id, reactionChange.row);
                    }
                    setContacts((current) => applyReactionRealtime(current, viewer.id, reactionChange));
                    return;
                }
                const incoming = chatInsertFromRealtime(payload);
                if (!incoming) {
                    return;
                }
                const held = heldUnreadRef.current.has(incoming.conversationId);
                const openId = held ? null : openUserIdRef.current;
                setContacts((current) => applyIncomingChatMessage(current, viewer.id, incoming, { openContactUserId: openId }));
                if (
                    incoming.senderId !== viewer.id &&
                    shouldAutoMarkRead({
                        conversationId: incoming.conversationId,
                        openConversationId: openConversationRef.current,
                        heldConversationIds: Array.from(heldUnreadRef.current),
                    })
                ) {
                    const contact = contactsRef.current.find(
                        (item) => item.conversationId === incoming.conversationId || (item.group && item.userId === incoming.conversationId),
                    );
                    void markChatRead(incoming.conversationId, contact && !contact.group ? contact.userId : null);
                }
            },
        });
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('focus', scheduleRefreshChat);
        window.addEventListener('pageshow', scheduleRefreshChat);
        return () => {
            detachRealtime();
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('focus', scheduleRefreshChat);
            window.removeEventListener('pageshow', scheduleRefreshChat);
            const guard = refreshGuardRef.current;
            if (guard.timer) {
                clearTimeout(guard.timer);
                guard.timer = null;
            }
        };
    }, [viewer.id, tenantId]);

    useEffect(() => {
        if (!viewer.id || !tenantId) {
            return;
        }
        return attachChatReadReceipts({
            supabase: createBrowserSupabaseClient(),
            userId: viewer.id,
            tenantId,
            onPeerRead: (update) => {
                setContacts((current) => applyPeerReadReceipt(current, update, tenantId));
            },
        });
    }, [viewer.id, tenantId]);

    useEffect(() => {
        if (!viewer.id || !tenantId) {
            return;
        }
        return attachOwnChatRead({
            supabase: createBrowserSupabaseClient(),
            userId: viewer.id,
            tenantId,
            onOwnRead: (update) => {
                if (update.markedUnread) {
                    if (openConversationRef.current === update.conversationId) {
                        heldUnreadRef.current.add(update.conversationId);
                    }
                } else {
                    heldUnreadRef.current.delete(update.conversationId);
                }
                setContacts((current) => applyOwnChatRead(current, update, tenantId));
            },
        });
    }, [viewer.id, tenantId]);

    useEffect(() => {
        setFilteredItems(filterChatSidebarList(contacts, sidebarPanel, searchUser));
    }, [searchUser, contacts, sidebarPanel]);

    const selectedUser = contacts.find((person) => person.userId === openUserId) ?? null;
    openUserIdRef.current = openUserId;
    openConversationRef.current = selectedUser?.conversationId ?? null;
    contactsRef.current = contacts;
    useEffect(() => {
        const firstContact = filteredItems[0] ?? null;
        if (
            sidebarPanel !== 'chats' ||
            !shouldAutoSelectFirstConversation({
                threadsReady,
                isWideLayout,
                openUserId,
                firstContactUserId: firstContact?.userId ?? null,
                awaitingDeepLink,
            })
        ) {
            return;
        }
        selectUserRef.current(firstContact!);
    }, [threadsReady, isWideLayout, openUserId, filteredItems, awaitingDeepLink, sidebarPanel]);

    useEffect(() => {
        if (!isShowUserChat) {
            return;
        }
        const element = document.querySelector('.chat-conversation-box');
        if (!element) {
            return;
        }
        const pin = pinnedMessageRef.current;
        if (pin) {
            let target: Element | null = null;
            try {
                const safePin = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(pin) : pin.replace(/["\\]/g, '');
                target = element.querySelector(`[data-chat-message="${safePin}"]`);
            } catch {
                target = null;
            }
            if (target instanceof HTMLElement) {
                const key = `pin:${openUserId}:${pin}`;
                if (scrollKeyRef.current !== key) {
                    target.scrollIntoView({ block: 'center' });
                    scrollKeyRef.current = key;
                }
                return;
            }
        }
        const key = `bottom:${openUserId}:${selectedUser?.messages.length ?? 0}`;
        if (scrollKeyRef.current === key) {
            return;
        }
        element.scrollTop = element.scrollHeight;
        scrollKeyRef.current = key;
    }, [isShowUserChat, openUserId, selectedUser?.messages.length, focusMessageId]);

    useEffect(() => {
        if (!focusMessageId) {
            return;
        }
        const timer = window.setTimeout(() => setFocusMessageId(null), 1800);
        return () => window.clearTimeout(timer);
    }, [focusMessageId]);

    const selectUser = (user: ChatContactView) => {
        pinnedMessageRef.current = null;
        scrollKeyRef.current = null;
        const alreadyOpen = openUserIdRef.current === user.userId;
        const held = user.conversationId ? heldUnreadRef.current.has(user.conversationId) : false;
        setReadMenuFor(null);
        setOpenUserId(user.userId);
        setIsShowUserChat(true);
        setAwaitingDeepLink(false);
        openUserIdRef.current = user.userId;
        openConversationRef.current = user.conversationId;
        if (held && alreadyOpen) {
            return;
        }
        if (user.conversationId) {
            heldUnreadRef.current.delete(user.conversationId);
            setContacts((current) => applyChatReadMark(current, user.userId, false));
            void markChatRead(user.conversationId, user.group ? null : user.userId);
        }
    };
    selectUserRef.current = selectUser;

    const openNewMessageModal = () => {
        setReadMenuFor(null);
        setNewMessageOpen(true);
    };

    const startChatFromNewMessageModal = (userId: string) => {
        const person = contactsRef.current.find((item) => item.userId === userId && !item.group);
        setNewMessageOpen(false);
        if (person) {
            selectUser(person);
        }
    };

    const openDeepLinkedChat = (userId: string, messageId: string | null) => {
        const person = contactsRef.current.find((item) => item.userId === userId);
        if (!person) {
            setAwaitingDeepLink(false);
            return;
        }
        setAwaitingDeepLink(false);
        selectUserRef.current(person);
        pinnedMessageRef.current = messageId;
        setFocusMessageId(messageId);
    };
    const backToConversationList = () => {
        setReadMenuFor(null);
        setIsShowUserChat(false);
        closeReactionPicker();
        setComposerEmojiOpen(false);
    };
    const stopReadAction = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
        event.preventDefault();
        event.stopPropagation();
    };

    const applyReactionToggle = (messageId: string, emoji: string, added: boolean) => {
        if (!selectedUser) {
            return;
        }
        setContacts((current) =>
            applyReactionToggleLocal({
                contacts: current,
                contactUserId: selectedUser.userId,
                messageId,
                emoji,
                viewerId: viewer.id,
                added,
            }),
        );
    };

    const handlePickReaction = async (emoji: string) => {
        if (!reactionPicker) {
            return;
        }
        const messageId = reactionPicker.messageId;
        closeReactionPicker();
        const result = await toggleChatReaction({ messageId, emoji });
        if (!result.ok) {
            return;
        }
        applyReactionToggle(messageId, emoji, result.added);
    };

    const toggleBadgeReaction = async (message: ChatMessageView) => {
        if (!selectedUser || selectedUser.userId === message.fromUserId) {
            return;
        }
        const mine = message.reactions?.items.find((item) => item.mine);
        if (!mine) {
            const node = document.querySelector(`[data-chat-message="${message.id}"] [data-chat-message-bubble]`);
            if (node instanceof HTMLElement) {
                openReactionPicker(message.id, node.getBoundingClientRect(), false);
            }
            return;
        }
        const result = await toggleChatReaction({ messageId: message.id, emoji: mine.emoji });
        if (!result.ok) {
            return;
        }
        applyReactionToggle(message.id, mine.emoji, result.added);
    };

    const pickerMessage = reactionPicker && selectedUser ? selectedUser.messages.find((message) => message.id === reactionPicker.messageId) : null;
    const markConversationRead = (user: ChatContactView) => {
        if (user.conversationId) {
            heldUnreadRef.current.delete(user.conversationId);
        }
        setContacts((current) => applyChatReadMark(current, user.userId, false));
        if (user.conversationId) {
            void markChatRead(user.conversationId, user.group ? null : user.userId);
        }
    };
    const markConversationUnread = (user: ChatContactView) => {
        if (openUserIdRef.current === user.userId && user.conversationId) {
            heldUnreadRef.current.add(user.conversationId);
        }
        setContacts((current) => applyChatReadMark(current, user.userId, true));
        void markChatUnread({
            conversationId: user.conversationId,
            otherUserId: user.group ? null : user.userId,
        }).then((result) => {
            if (!result.ok) {
                showChatError(result.error);
                return;
            }
            if (openUserIdRef.current === user.userId) {
                heldUnreadRef.current.add(result.conversationId);
            }
            setContacts((current) =>
                applyChatReadMark(
                    current.map((item) => (item.userId === user.userId ? { ...item, conversationId: result.conversationId } : item)),
                    user.userId,
                    true,
                ),
            );
        });
    };
    const showZeroConversationsEmpty = threadsReady && contacts.length === 0;
    const showChatError = (message: string) => {
        const toast: any = Swal.mixin({
            toast: true,
            position: 'top',
            showConfirmButton: false,
            timer: 3000,
            customClass: { container: 'toast' },
        });
        toast.fire({
            icon: 'error',
            title: message,
            padding: '10px 20px',
        });
    };
    const insertComposerEmoji = (emoji: string) => {
        const input = messageInputRef.current;
        const start = input?.selectionStart ?? textMessage.length;
        const end = input?.selectionEnd ?? textMessage.length;
        const next = insertEmojiAtCursor(textMessage, emoji, start, end);
        setTextMessage(next.value);
        window.requestAnimationFrame(() => {
            const el = messageInputRef.current;
            if (!el) {
                return;
            }
            el.focus();
            el.setSelectionRange(next.selectionStart, next.selectionEnd);
        });
    };

    const sendMessage = () => {
        const text = textMessage.trim();
        if (!text || !selectedUser || !viewer.id) {
            return;
        }
        setComposerEmojiOpen(false);
        pinnedMessageRef.current = null;
        scrollKeyRef.current = null;
        const contactUserId = selectedUser.userId;
        const conversationId = selectedUser.conversationId;
        const group = selectedUser.group;
        const pendingId = `pending:${crypto.randomUUID()}`;
        const createdAt = new Date().toISOString();
        setTextMessage('');
        setContacts((current) => appendOptimisticMessage(current, { contactUserId, viewerId: viewer.id, pendingId, body: text, createdAt }));
        void sendChatMessage({
            conversationId,
            otherUserId: group ? null : contactUserId,
            body: text,
        })
            .then((result) => {
                if (!result.ok) {
                    setContacts((current) => removePendingMessage(current, contactUserId, pendingId));
                    setTextMessage(text);
                    showChatError(result.error);
                    toast.error(result.error);
                    return;
                }
                toast.success('Message sent');
                heldUnreadRef.current.delete(result.message.conversationId);
                if (conversationId) {
                    heldUnreadRef.current.delete(conversationId);
                }
                setContacts((current) =>
                    applyChatReadMark(
                        confirmSentMessage(current, {
                            contactUserId,
                            viewerId: viewer.id,
                            pendingId,
                            message: {
                                id: result.message.id,
                                conversationId: result.message.conversationId,
                                senderId: viewer.id,
                                body: text,
                                createdAt: result.message.createdAt,
                            },
                        }),
                        contactUserId,
                        false,
                    ),
                );
            })
            .catch(() => {
                setContacts((current) => removePendingMessage(current, contactUserId, pendingId));
                setTextMessage(text);
                const message = 'Could not send that message.';
                showChatError(message);
                toast.error(message);
            });
    };
    const sendMessageHandle = (event: any) => {
        if (event.key === 'Enter') {
            sendMessage();
        }
    };
    const composerHasText = textMessage.trim().length > 0;
    const viewerAvatarLoading = Boolean(viewer.id) && !threadsReady && !(viewer.path?.trim() ?? '');

    return (
        <div className="chat-app">
            <ChatNewMessageModal open={newMessageOpen} contacts={contacts} onClose={() => setNewMessageOpen(false)} onStartChat={startChatFromNewMessageModal} />
            {deepLinkMounted ? (
                <Suspense fallback={null}>
                    <ChatDeepLink ready={Boolean(viewer.id)} contacts={contacts} onOpen={openDeepLinkedChat} />
                </Suspense>
            ) : null}
            <div className="relative flex h-[calc(100dvh-175px)] min-h-0 gap-5 overflow-hidden sm:h-[calc(100vh-150px)]">
                <div data-chat-contact-sidebar="" data-chat-sidebar-panel={sidebarPanel} className={chatContactSidebarClass(isShowUserChat)}>
                    <div className="flex items-center justify-between">
                        <div className="flex items-center">
                            <div className="relative flex-none">
                                <ChatViewerAvatar viewer={viewer} loading={viewerAvatarLoading} className="h-12 w-12" />
                                <OnlineStatusDot userId={viewer.id} size="md" />
                            </div>
                            <div className="mx-3">
                                <p className="mb-1 font-semibold">{viewer.name}</p>
                                <p className="text-xs text-white-dark">{viewer.designation}</p>
                            </div>
                        </div>
                        <div className="dropdown">
                            <Dropdown
                                offset={[0, 5]}
                                placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                btnClassName="bg-[#f4f4f4] dark:bg-[#1b2e4b] hover:bg-primary-light w-8 h-8 rounded-full !flex justify-center items-center hover:text-primary"
                                popperClassName={CHAT_DROPDOWN_POPPER_CLASS}
                                button={<IconHorizontalDots className="opacity-70" />}
                            >
                                <ul className="whitespace-nowrap">
                                    <li>
                                        <button type="button">
                                            <IconSettings className="h-4.5 w-4.5 shrink-0 ltr:mr-1 rtl:ml-1" />
                                            Settings
                                        </button>
                                    </li>
                                    <li>
                                        <button type="button">
                                            <IconHelpCircle className="h-4.5 w-4.5 shrink-0 ltr:mr-1 rtl:ml-1" />
                                            Help & feedback
                                        </button>
                                    </li>
                                    <li>
                                        <button type="button">
                                            <IconLogin className="shrink-0 ltr:mr-1 rtl:ml-1" />
                                            Sign Out
                                        </button>
                                    </li>
                                </ul>
                            </Dropdown>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <input type="text" className="peer form-input ltr:pr-9 rtl:pl-9" placeholder="Searching..." value={searchUser} onChange={(e) => setSearchUser(e.target.value)} />
                            <div className="absolute top-1/2 -translate-y-1/2 peer-focus:text-primary ltr:right-2 rtl:left-2">
                                <IconSearch />
                            </div>
                        </div>
                        {sidebarPanel === 'chats' ? (
                            <button
                                type="button"
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#f4f4f4] text-white-dark hover:bg-primary-light hover:text-primary dark:bg-[#1b2e4b]"
                                aria-label="New message"
                                data-chat-new-message-trigger="chats"
                                onClick={openNewMessageModal}
                            >
                                <IconPlus className="h-5 w-5" />
                            </button>
                        ) : null}
                    </div>
                    <div className="flex items-center justify-between text-xs">
                        <button
                            type="button"
                            className={sidebarPanel === 'chats' ? 'text-primary' : 'hover:text-primary'}
                            onClick={() => {
                                setReadMenuFor(null);
                                setSidebarPanel('chats');
                            }}
                        >
                            <IconMessagesDot className="mx-auto mb-1" />
                            Chats
                        </button>

                        <button type="button" className="hover:text-primary">
                            <IconPhone className="mx-auto mb-1" />
                            Calls
                        </button>

                        <button
                            type="button"
                            className={sidebarPanel === 'contacts' ? 'text-primary' : 'hover:text-primary'}
                            onClick={() => {
                                setReadMenuFor(null);
                                setSidebarPanel('contacts');
                            }}
                        >
                            <IconUserPlus className="mx-auto mb-1" />
                            Contacts
                        </button>

                        <button type="button" className="group hover:text-primary">
                            <IconBell className="mx-auto mb-1 h-5 w-5" />
                            Notification
                        </button>
                    </div>
                    <div className="h-px w-full border-b border-white-light dark:border-[#1b2e4b]"></div>
                    <div className="!mt-0 min-h-0 flex-1">
                        <div className="chat-users relative min-h-0 flex-1 space-y-0.5 overflow-x-hidden overflow-y-auto ltr:-mr-3.5 ltr:pr-3.5 rtl:-ml-3.5 rtl:pl-3.5">
                            {threadsReady ? (
                                filteredItems.map((person: ChatContactView) => {
                                const unread = isChatUnread(person);
                                const manualUnread = person.markedUnread && person.unreadCount === 0;
                                const previewCheck = conversationPreviewCheck(person);
                                const selected = selectedUser && selectedUser.userId === person.userId;
                                return (
                                    <div
                                        key={person.userId}
                                        role="button"
                                        tabIndex={0}
                                        className={`relative flex w-full cursor-pointer items-center gap-1 rounded-md hover:bg-gray-100 hover:text-primary dark:hover:bg-[#050b14] dark:hover:text-primary ${
                                            selected ? 'bg-gray-100 text-primary dark:bg-[#050b14] dark:text-primary' : ''
                                        }`}
                                        onMouseDown={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            selectUser(person);
                                        }}
                                        onClick={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            selectUser(person);
                                        }}
                                        onKeyDown={(event) => {
                                            if (event.target !== event.currentTarget) {
                                                return;
                                            }
                                            if (event.key !== 'Enter' && event.key !== ' ') {
                                                return;
                                            }
                                            event.preventDefault();
                                            event.stopPropagation();
                                            selectUser(person);
                                        }}
                                    >
                                        <div className="flex min-w-0 flex-1 items-center gap-2 p-2">
                                            {manualUnread ? <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary" data-chat-unread="dot" /> : null}
                                            <div className="relative shrink-0">
                                                <ChatPersonAvatar name={person.name} path={person.path} className="h-12 w-12" />
                                                {person.group ? null : <OnlineStatusDot userId={person.userId} size="md" />}
                                            </div>
                                            <div className="min-w-0 flex-1 ltr:text-left rtl:text-right">
                                                <div className="flex items-center gap-2">
                                                    <p className={`min-w-0 flex-1 truncate ${unread ? 'font-bold' : 'font-semibold'}`}>{person.name}</p>
                                                    <p className="shrink-0 whitespace-nowrap text-xs font-semibold">{formatChatClock(person.lastMessageAt)}</p>
                                                </div>
                                                <div className="mt-0.5 flex items-center gap-2">
                                                    <p className={`flex min-w-0 flex-1 items-center gap-1 text-xs ${unread ? 'font-bold text-black dark:text-white-light' : 'text-white-dark'}`}>
                                                        {previewCheck ? <ChatDeliveryChecks state={previewCheck} /> : null}
                                                        <span className="min-w-0 truncate">{person.preview}</span>
                                                    </p>
                                                    {person.unreadCount > 0 ? (
                                                        <span
                                                            data-chat-unread="count"
                                                            className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#25D366] px-1 text-[10px] font-bold leading-none text-white"
                                                        >
                                                            {person.unreadCount > 99 ? '99+' : person.unreadCount}
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="relative shrink-0">
                                            <button
                                                type="button"
                                                data-chat-read-action="menu"
                                                aria-label="Conversation actions"
                                                className="grid h-8 w-8 shrink-0 place-content-center rounded-full text-white-dark hover:text-primary"
                                                onMouseDown={stopReadAction}
                                                onClick={(event) => {
                                                    stopReadAction(event);
                                                    setReadMenuFor((current) => (current === person.userId ? null : person.userId));
                                                }}
                                            >
                                                <IconHorizontalDots className="h-4 w-4 opacity-70" />
                                            </button>
                                            {readMenuFor === person.userId ? (
                                                <button
                                                    type="button"
                                                    data-chat-read-action="toggle"
                                                    className="absolute top-full z-20 mt-1 whitespace-nowrap rounded-md bg-white px-2 py-1 text-xs font-medium text-gray-700 shadow ring-1 ring-black/10 ltr:right-0 rtl:left-0 dark:bg-[#0e1726] dark:text-white-dark"
                                                    onMouseDown={stopReadAction}
                                                    onClick={(event) => {
                                                        stopReadAction(event);
                                                        setReadMenuFor(null);
                                                        if (isChatUnread(person)) {
                                                            markConversationRead(person);
                                                        } else {
                                                            markConversationUnread(person);
                                                        }
                                                    }}
                                                >
                                                    {isChatUnread(person) ? 'Mark as Read' : 'Mark as Unread'}
                                                </button>
                                            ) : null}
                                        </div>
                                    </div>
                                );
                            })
                            ) : (
                                <ChatThreadRowsSkeleton />
                            )}
                        </div>
                    </div>
                </div>
                <div className={chatThreadPaneClass(isShowUserChat)}>
                <div className="panel flex h-full min-h-0 flex-col p-0">
                    {!isShowUserChat && (
                        <div className={`relative flex h-full items-center justify-center p-4 max-md:hidden ${showZeroConversationsEmpty ? '' : 'hidden'}`}>
                            <div className="flex flex-col items-center justify-center py-8">
                                <div className="mb-8 h-[calc(100vh_-_320px)] min-h-[120px] w-[280px] text-white dark:text-black md:w-[430px]">
                                    <svg xmlns="http://www.w3.org/2000/svg" data-name="Layer 1" className="h-full w-full" viewBox="0 0 891.29496 745.19434" xmlns-xlink="http://www.w3.org/1999/xlink">
                                        <ellipse cx="418.64354" cy="727.19434" rx="352" ry="18" fill={isDark ? '#888ea8' : '#e6e6e6'} />
                                        <path
                                            d="M778.64963,250.35008h-3.99878V140.80476a63.40187,63.40187,0,0,0-63.4018-63.40193H479.16232a63.40188,63.40188,0,0,0-63.402,63.4017v600.9744a63.40189,63.40189,0,0,0,63.4018,63.40192H711.24875a63.40187,63.40187,0,0,0,63.402-63.40168V328.32632h3.99878Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#3f3d56"
                                        />
                                        <path
                                            d="M761.156,141.24713v600.09a47.35072,47.35072,0,0,1-47.35,47.35h-233.2a47.35084,47.35084,0,0,1-47.35-47.35v-600.09a47.3509,47.3509,0,0,1,47.35-47.35h28.29a22.50659,22.50659,0,0,0,20.83,30.99h132.96a22.50672,22.50672,0,0,0,20.83-30.99h30.29A47.35088,47.35088,0,0,1,761.156,141.24713Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="currentColor"
                                        />
                                        <path
                                            d="M686.03027,400.0032q-2.32543,1.215-4.73047,2.3-2.18994.99-4.4497,1.86c-.5503.21-1.10987.42-1.66992.63a89.52811,89.52811,0,0,1-13.6001,3.75q-3.43506.675-6.96,1.06-2.90991.33-5.87989.47c-1.41015.07-2.82031.1-4.24023.1a89.84124,89.84124,0,0,1-16.75977-1.57c-1.44043-.26-2.85009-.57-4.26025-.91a88.77786,88.77786,0,0,1-19.66992-7.26c-.56006-.28-1.12012-.58-1.68018-.87-.83008-.44-1.63965-.9-2.4497-1.38.38964-.54.81005-1.07,1.23974-1.59a53.03414,53.03414,0,0,1,78.87012-4.1,54.27663,54.27663,0,0,1,5.06006,5.86C685.25977,398.89316,685.6499,399.44321,686.03027,400.0032Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#6c63ff"
                                        />
                                        <circle cx="492.14325" cy="234.76352" r="43.90974" fill="#2f2e41" />
                                        <circle cx="642.49883" cy="327.46205" r="32.68086" transform="translate(-232.6876 270.90663) rotate(-28.66315)" fill="#a0616a" />
                                        <path
                                            d="M676.8388,306.90589a44.44844,44.44844,0,0,1-25.402,7.85033,27.23846,27.23846,0,0,0,10.796,4.44154,89.62764,89.62764,0,0,1-36.61.20571,23.69448,23.69448,0,0,1-7.66395-2.63224,9.699,9.699,0,0,1-4.73055-6.3266c-.80322-4.58859,2.77227-8.75743,6.488-11.567a47.85811,47.85811,0,0,1,40.21662-8.03639c4.49246,1.16124,8.99288,3.12327,11.91085,6.731s3.78232,9.16981,1.00224,12.88488Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#2f2e41"
                                        />
                                        <path
                                            d="M644.5,230.17319a89.98675,89.98675,0,0,0-46.83984,166.83l.58007.34q.72.43506,1.43995.84c.81005.48,1.61962.94,2.4497,1.38.56006.29,1.12012.59,1.68018.87a88.77786,88.77786,0,0,0,19.66992,7.26c1.41016.34,2.81982.65,4.26025.91a89.84124,89.84124,0,0,0,16.75977,1.57c1.41992,0,2.83008-.03,4.24023-.1q2.97-.135,5.87989-.47,3.52513-.39,6.96-1.06a89.52811,89.52811,0,0,0,13.6001-3.75c.56005-.21,1.11962-.42,1.66992-.63q2.26464-.87,4.4497-1.86,2.40015-1.08,4.73047-2.3a90.7919,90.7919,0,0,0,37.03955-35.97c.04-.07995.09034-.16.13038-.24a89.30592,89.30592,0,0,0,9.6499-26.41,90.051,90.051,0,0,0-88.3501-107.21Zm77.06006,132.45c-.08008.14-.1499.28-.23.41a88.17195,88.17195,0,0,1-36.48,35.32q-2.29542,1.2-4.66992,2.25c-1.31006.59-2.64991,1.15-4,1.67-.57032.22-1.14991.44-1.73.64a85.72126,85.72126,0,0,1-11.73,3.36,84.69473,84.69473,0,0,1-8.95019,1.41c-1.8501.2-3.73.34-5.62012.41-1.21.05-2.42969.08-3.6499.08a86.762,86.762,0,0,1-16.21973-1.51,85.62478,85.62478,0,0,1-9.63037-2.36,88.46592,88.46592,0,0,1-13.98974-5.67c-.52-.27-1.04-.54-1.5503-.82-.73-.39-1.46972-.79-2.18994-1.22-.54-.3-1.08008-.62-1.60986-.94-.31006-.18-.62012-.37-.93018-.56a88.06851,88.06851,0,1,1,123.18018-32.47Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#3f3d56"
                                        />
                                        <path
                                            d="M624.2595,268.86254c-.47244-4.968-6.55849-8.02647-11.3179-6.52583s-7.88411,6.2929-8.82863,11.19308a16.0571,16.0571,0,0,0,2.16528,12.12236c2.40572,3.46228,6.82664,5.623,10.95,4.74406,4.70707-1.00334,7.96817-5.59956,8.90127-10.32105s.00667-9.58929-.91854-14.31234Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#2f2e41"
                                        />
                                        <path
                                            d="M691.24187,275.95964c-.47245-4.968-6.5585-8.02646-11.3179-6.52582s-7.88412,6.29289-8.82864,11.19307a16.05711,16.05711,0,0,0,2.16529,12.12236c2.40571,3.46228,6.82663,5.623,10.95,4.74406,4.70707-1.00334,7.96817-5.59955,8.90127-10.32105s.00667-9.58929-.91853-14.31234Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#2f2e41"
                                        />
                                        <path
                                            d="M488.93638,356.14169a4.47525,4.47525,0,0,1-3.30664-1.46436L436.00767,300.544a6.02039,6.02039,0,0,0-4.42627-1.94727H169.3618a15.02615,15.02615,0,0,1-15.00928-15.00927V189.025a15.02615,15.02615,0,0,1,15.00928-15.00928H509.087A15.02615,15.02615,0,0,1,524.0963,189.025v94.5625A15.02615,15.02615,0,0,1,509.087,298.59676h-9.63135a6.01157,6.01157,0,0,0-6.00464,6.00489v47.0332a4.474,4.474,0,0,1-2.87011,4.1958A4.52563,4.52563,0,0,1,488.93638,356.14169Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="currentColor"
                                        />
                                        <path
                                            d="M488.93638,356.14169a4.47525,4.47525,0,0,1-3.30664-1.46436L436.00767,300.544a6.02039,6.02039,0,0,0-4.42627-1.94727H169.3618a15.02615,15.02615,0,0,1-15.00928-15.00927V189.025a15.02615,15.02615,0,0,1,15.00928-15.00928H509.087A15.02615,15.02615,0,0,1,524.0963,189.025v94.5625A15.02615,15.02615,0,0,1,509.087,298.59676h-9.63135a6.01157,6.01157,0,0,0-6.00464,6.00489v47.0332a4.474,4.474,0,0,1-2.87011,4.1958A4.52563,4.52563,0,0,1,488.93638,356.14169ZM169.3618,176.01571A13.024,13.024,0,0,0,156.35252,189.025v94.5625a13.024,13.024,0,0,0,13.00928,13.00927H431.5814a8.02436,8.02436,0,0,1,5.90039,2.59571l49.62208,54.1333a2.50253,2.50253,0,0,0,4.34716-1.69092v-47.0332a8.0137,8.0137,0,0,1,8.00464-8.00489H509.087a13.024,13.024,0,0,0,13.00928-13.00927V189.025A13.024,13.024,0,0,0,509.087,176.01571Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#3f3d56"
                                        />
                                        <circle cx="36.81601" cy="125.19345" r="13.13371" fill="#6c63ff" />
                                        <path
                                            d="M493.76439,275.26947H184.68447a7.00465,7.00465,0,1,1,0-14.00929H493.76439a7.00465,7.00465,0,0,1,0,14.00929Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill={isDark ? '#888ea8' : '#e6e6e6'}
                                        />
                                        <path
                                            d="M393.07263,245.49973H184.68447a7.00465,7.00465,0,1,1,0-14.00929H393.07263a7.00464,7.00464,0,0,1,0,14.00929Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill={isDark ? '#888ea8' : '#e6e6e6'}
                                        />
                                        <path
                                            d="M709.41908,676.83065a4.474,4.474,0,0,1-2.87011-4.1958v-47.0332a6.01157,6.01157,0,0,0-6.00464-6.00489H690.913a15.02615,15.02615,0,0,1-15.00928-15.00927V510.025A15.02615,15.02615,0,0,1,690.913,495.01571H1030.6382a15.02615,15.02615,0,0,1,15.00928,15.00928v94.5625a15.02615,15.02615,0,0,1-15.00928,15.00927H768.4186a6.02039,6.02039,0,0,0-4.42627,1.94727l-49.62207,54.1333a4.47525,4.47525,0,0,1-3.30664,1.46436A4.52563,4.52563,0,0,1,709.41908,676.83065Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="currentColor"
                                        />
                                        <path
                                            d="M709.41908,676.83065a4.474,4.474,0,0,1-2.87011-4.1958v-47.0332a6.01157,6.01157,0,0,0-6.00464-6.00489H690.913a15.02615,15.02615,0,0,1-15.00928-15.00927V510.025A15.02615,15.02615,0,0,1,690.913,495.01571H1030.6382a15.02615,15.02615,0,0,1,15.00928,15.00928v94.5625a15.02615,15.02615,0,0,1-15.00928,15.00927H768.4186a6.02039,6.02039,0,0,0-4.42627,1.94727l-49.62207,54.1333a4.47525,4.47525,0,0,1-3.30664,1.46436A4.52563,4.52563,0,0,1,709.41908,676.83065ZM690.913,497.01571A13.024,13.024,0,0,0,677.9037,510.025v94.5625A13.024,13.024,0,0,0,690.913,617.59676h9.63135a8.0137,8.0137,0,0,1,8.00464,8.00489v47.0332a2.50253,2.50253,0,0,0,4.34716,1.69092l49.62208-54.1333a8.02436,8.02436,0,0,1,5.90039-2.59571h262.2196a13.024,13.024,0,0,0,13.00928-13.00927V510.025a13.024,13.024,0,0,0-13.00928-13.00928Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#3f3d56"
                                        />
                                        <path
                                            d="M603.53027,706.11319a89.06853,89.06853,0,0,1-93.65039,1.49,54.12885,54.12885,0,0,1,9.40039-12.65,53.43288,53.43288,0,0,1,83.90967,10.56994C603.2998,705.71316,603.41992,705.91318,603.53027,706.11319Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#6c63ff"
                                        />
                                        <circle cx="398.44256" cy="536.68841" r="44.20157" fill="#2f2e41" />
                                        <circle cx="556.81859" cy="629.4886" r="32.89806" transform="translate(-416.96496 738.72884) rotate(-61.33685)" fill="#ffb8b8" />
                                        <path
                                            d="M522.25039,608.79582a44.74387,44.74387,0,0,0,25.57085,7.9025,27.41946,27.41946,0,0,1-10.8677,4.47107,90.22316,90.22316,0,0,0,36.85334.20707,23.852,23.852,0,0,0,7.71488-2.64973,9.76352,9.76352,0,0,0,4.762-6.36865c.80855-4.61909-2.7907-8.81563-6.53113-11.64387a48.17616,48.17616,0,0,0-40.4839-8.08981c-4.52231,1.169-9.05265,3.144-11.99,6.77579s-3.80746,9.23076-1.0089,12.97052Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#2f2e41"
                                        />
                                        <path
                                            d="M555.5,721.17319a89.97205,89.97205,0,1,1,48.5708-14.21875A89.87958,89.87958,0,0,1,555.5,721.17319Zm0-178a88.00832,88.00832,0,1,0,88,88A88.09957,88.09957,0,0,0,555.5,543.17319Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill="#3f3d56"
                                        />
                                        <circle cx="563.81601" cy="445.19345" r="13.13371" fill="#6c63ff" />
                                        <path
                                            d="M1020.76439,595.26947H711.68447a7.00465,7.00465,0,1,1,0-14.00929h309.07992a7.00464,7.00464,0,0,1,0,14.00929Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill={isDark ? '#888ea8' : '#e6e6e6'}
                                        />
                                        <path
                                            d="M920.07263,565.49973H711.68447a7.00465,7.00465,0,1,1,0-14.00929H920.07263a7.00465,7.00465,0,0,1,0,14.00929Z"
                                            transform="translate(-154.35252 -77.40283)"
                                            fill={isDark ? '#888ea8' : '#e6e6e6'}
                                        />
                                        <ellipse cx="554.64354" cy="605.66091" rx="24.50394" ry="2.71961" fill={isDark ? '#888ea8' : '#e6e6e6'} />
                                        <ellipse cx="335.64354" cy="285.66091" rx="24.50394" ry="2.71961" fill={isDark ? '#888ea8' : '#e6e6e6'} />
                                    </svg>
                                </div>
                                <p className="mx-auto flex max-w-[190px] justify-center rounded-md bg-white-dark/20 p-2 font-semibold">
                                    <IconMessage className="ltr:mr-2 rtl:ml-2" />
                                    No conversations yet
                                </p>
                            </div>
                        </div>
                    )}
                    {!isShowUserChat && !showZeroConversationsEmpty ? (
                        <div className="relative flex h-full items-center justify-center p-4 max-md:hidden">
                            <ChatMessagePaneSkeleton />
                        </div>
                    ) : null}
                    {isShowUserChat && selectedUser ? (
                        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                            <div className="flex items-center justify-between p-4">
                                <div className="flex items-center gap-1.5 sm:gap-2">
                                    <button
                                        type="button"
                                        data-chat-back=""
                                        aria-label="Back to conversations"
                                        onClick={backToConversationList}
                                        className="grid h-10 w-10 shrink-0 place-content-center rounded-full text-primary hover:bg-primary/10 md:hidden"
                                    >
                                        <IconArrowLeft className="h-5 w-5" />
                                    </button>
                                    <div className="relative flex-none">
                                        <ChatPersonAvatar name={selectedUser.name} path={selectedUser.path} className="h-10 w-10 sm:h-12 sm:w-12" />
                                        {selectedUser.group ? null : <OnlineStatusDot userId={selectedUser.userId} size="md" />}
                                    </div>
                                    <div className="mx-3">
                                        <p className="font-semibold">{selectedUser.name}</p>
                                        <p className="text-xs text-white-dark">{!selectedUser.group && isOnline(selectedUser.userId) ? 'Active now' : 'Last seen at ' + formatChatClock(selectedUser.lastMessageAt)}</p>
                                    </div>
                                </div>
                                <div className="flex gap-3 sm:gap-5">
                                    <button type="button">
                                        <IconPhoneCall className="hover:text-primary" />
                                    </button>

                                    <button type="button">
                                        <IconVideo className="h-5 w-5 hover:text-primary" />
                                    </button>
                                    <div className="dropdown">
                                        <Dropdown
                                            placement={`${isRtl ? 'bottom-start' : 'bottom-end'}`}
                                            btnClassName="bg-[#f4f4f4] dark:bg-[#1b2e4b] hover:bg-primary-light w-8 h-8 rounded-full !flex justify-center items-center"
                                            popperClassName={CHAT_DROPDOWN_POPPER_CLASS}
                                            button={<IconHorizontalDots className="rotate-90 opacity-70 hover:text-primary" />}
                                        >
                                            <ul className="text-black dark:text-white-dark">
                                                <li>
                                                    <button type="button">
                                                        <IconSearch className="shrink-0 ltr:mr-2 rtl:ml-2" />
                                                        Search
                                                    </button>
                                                </li>
                                                <li>
                                                    <button type="button">
                                                        <IconCopy className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                        Copy
                                                    </button>
                                                </li>
                                                <li>
                                                    <button type="button">
                                                        <IconTrashLines className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                        Delete
                                                    </button>
                                                </li>
                                                <li>
                                                    <button type="button">
                                                        <IconShare className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                        Share
                                                    </button>
                                                </li>
                                                <li>
                                                    <button type="button">
                                                        <IconSettings className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                        Settings
                                                    </button>
                                                </li>
                                            </ul>
                                        </Dropdown>
                                    </div>
                                </div>
                            </div>
                            <div className="h-px w-full border-b border-white-light dark:border-[#1b2e4b]"></div>

                            <PerfectScrollbar className="chat-conversation-box relative min-h-0 flex-1 overflow-x-hidden sm:min-h-[300px]">
                                <div
                                    className="min-h-0 touch-pan-y space-y-3 overflow-x-hidden p-4 pb-4"
                                    onTouchStart={onTimestampSwipeTouchStart}
                                    onTouchMove={onTimestampSwipeTouchMove}
                                    onTouchEnd={resetTimestampSwipe}
                                    onTouchCancel={resetTimestampSwipe}
                                >
                                    <p className="py-2 text-center text-xs text-white-dark">{`Today ${formatChatClock(selectedUser.lastMessageAt)}`}</p>
                                    {selectedUser.messages && selectedUser.messages.length ? (
                                        <>
                                            {selectedUser.messages.map((message) => {
                                                const outgoing = selectedUser.userId === message.fromUserId;
                                                const isOwnMessage = outgoing;
                                                const receipt = outgoing
                                                    ? readReceiptForMessage({
                                                          messages: selectedUser.messages,
                                                          messageId: message.id,
                                                          contactUserId: selectedUser.userId,
                                                          peerLastReadAt: selectedUser.peerLastReadAt,
                                                          group: selectedUser.group,
                                                      })
                                                    : null;
                                                const showReadReceipt =
                                                    receipt &&
                                                    isLatestOutgoingMessage(message.id, selectedUser.messages, selectedUser.userId);
                                                const reactionFocused = !isOwnMessage && reactionPicker?.messageId === message.id;
                                                const showDesktopTrigger = !isOwnMessage && (hoverReactionFor === message.id || reactionFocused);
                                                const rowSlideClass = timestampSwipeAnimating ? 'transition-transform duration-200 ease-out' : '';
                                                return (
                                                    <div
                                                        key={message.id}
                                                        data-chat-message={message.id}
                                                        className={`relative ${reactionFocused ? 'z-30' : ''}`}
                                                        onMouseEnter={() => setHoverReactionFor(message.id)}
                                                        onMouseLeave={() => setHoverReactionFor((current) => (current === message.id ? null : current))}
                                                    >
                                                        <span
                                                            className={`pointer-events-none absolute right-0 top-1/2 z-0 -translate-y-1/2 text-[11px] text-white-dark tabular-nums whitespace-nowrap transition-opacity duration-200 ${
                                                                timestampSwipePx > 0 ? 'opacity-100' : 'opacity-0'
                                                            }`}
                                                            aria-hidden={timestampSwipePx <= 0}
                                                        >
                                                            {formatChatClock(message.createdAt)}
                                                        </span>
                                                        <div
                                                            className={rowSlideClass}
                                                            style={
                                                                timestampSwipePx > 0
                                                                    ? { transform: `translateX(-${timestampSwipePx}px)` }
                                                                    : undefined
                                                            }
                                                        >
                                                        <div className={`flex items-start gap-3 ${selectedUser.userId === message.fromUserId ? 'justify-end' : ''}`}>
                                                            <div className={`flex-none ${selectedUser.userId === message.fromUserId ? 'order-2' : ''}`}>
                                                                {selectedUser.userId === message.fromUserId ? (
                                                                    <span className="relative inline-flex">
                                                                        <ChatViewerAvatar viewer={viewer} loading={viewerAvatarLoading} className="h-10 w-10" />
                                                                        <OnlineStatusDot userId={viewer.id} />
                                                                    </span>
                                                                ) : (
                                                                    ''
                                                                )}
                                                                {selectedUser.userId !== message.fromUserId ? (
                                                                    <span className="relative inline-flex">
                                                                        <ChatPersonAvatar name={selectedUser.name} path={selectedUser.path} className="h-10 w-10" />
                                                                        {selectedUser.group ? null : <OnlineStatusDot userId={selectedUser.userId} />}
                                                                    </span>
                                                                ) : (
                                                                    ''
                                                                )}
                                                            </div>
                                                            <div className={`max-w-[min(100%,280px)] sm:max-w-md ${outgoing ? 'items-end' : 'items-start'} flex flex-col`}>
                                                                <div className={`group flex items-center gap-2 ${outgoing ? 'flex-row-reverse' : ''}`}>
                                                                    <div className={`relative flex flex-col overflow-visible ${outgoing ? 'items-end' : 'items-start'}`}>
                                                                        <div className="relative max-w-full">
                                                                            <div
                                                                                data-chat-message-bubble=""
                                                                                className={`select-none rounded-[20px] p-4 py-2 ${
                                                                                    message.fromUserId === selectedUser.userId
                                                                                        ? 'bg-primary text-white ltr:rounded-br-[6px] rtl:rounded-bl-[6px]'
                                                                                        : 'bg-[#e6e8ec] dark:bg-gray-800 ltr:rounded-bl-[6px] rtl:rounded-br-[6px]'
                                                                                }`}
                                                                                {...bindBubble(message.id, { allowReactions: !isOwnMessage })}
                                                                            >
                                                                                {message.text}
                                                                            </div>
                                                                            <ChatMessageBubbleTail outgoing={message.fromUserId === selectedUser.userId} />
                                                                        </div>
                                                                        {message.reactions ? (
                                                                            <div className={outgoing ? 'self-start' : undefined}>
                                                                                <ChatReactionBadge
                                                                                    outgoing={outgoing}
                                                                                    reactions={message.reactions}
                                                                                    readOnly={isOwnMessage}
                                                                                    onToggle={() => void toggleBadgeReaction(message)}
                                                                                />
                                                                            </div>
                                                                        ) : null}
                                                                    </div>
                                                                    {outgoing ? (
                                                                        <span className="pointer-events-none hidden shrink-0 text-[11px] text-white-dark tabular-nums whitespace-nowrap opacity-0 transition-opacity group-hover:opacity-100 sm:block">
                                                                            {formatChatClock(message.createdAt)}
                                                                        </span>
                                                                    ) : null}
                                                                    {!isOwnMessage ? (
                                                                        <div className="hidden shrink-0 sm:flex">
                                                                            <ChatReactionTriggerButton
                                                                                visible={showDesktopTrigger}
                                                                                onOpen={(rect) => openReactionPicker(message.id, rect, false)}
                                                                            />
                                                                        </div>
                                                                    ) : null}
                                                                    {!isOwnMessage ? (
                                                                        <span className="pointer-events-none hidden shrink-0 text-[11px] text-white-dark tabular-nums whitespace-nowrap opacity-0 transition-opacity group-hover:opacity-100 sm:block">
                                                                            {formatChatClock(message.createdAt)}
                                                                        </span>
                                                                    ) : null}
                                                                    <button
                                                                        type="button"
                                                                        aria-label="Add reaction"
                                                                        className={`shrink-0 sm:hidden ${selectedUser.userId === message.fromUserId ? 'hidden' : ''}`}
                                                                        onClick={(event) => {
                                                                            event.stopPropagation();
                                                                            const bubble = document.querySelector(`[data-chat-message="${message.id}"] [data-chat-message-bubble]`);
                                                                            if (bubble instanceof HTMLElement) {
                                                                                openReactionPicker(message.id, bubble.getBoundingClientRect(), false);
                                                                            }
                                                                        }}
                                                                        onTouchStart={(event) => {
                                                                            const touch = event.touches[0];
                                                                            if (!touch) {
                                                                                return;
                                                                            }
                                                                            const target = event.currentTarget;
                                                                            const holdTimer = window.setTimeout(() => {
                                                                                const bubble = document.querySelector(`[data-chat-message="${message.id}"] [data-chat-message-bubble]`);
                                                                                const rect = bubble instanceof HTMLElement ? bubble.getBoundingClientRect() : target.getBoundingClientRect();
                                                                                openReactionPicker(message.id, rect, false);
                                                                            }, CHAT_REACTION_LONG_PRESS_MS);
                                                                            const clearHold = () => {
                                                                                clearTimeout(holdTimer);
                                                                                target.removeEventListener('touchend', clearHold);
                                                                                target.removeEventListener('touchcancel', clearHold);
                                                                                target.removeEventListener('touchmove', clearHold);
                                                                            };
                                                                            target.addEventListener('touchend', clearHold);
                                                                            target.addEventListener('touchcancel', clearHold);
                                                                            target.addEventListener('touchmove', clearHold);
                                                                        }}
                                                                    >
                                                                        <IconMoodSmile className="hover:text-primary" />
                                                                    </button>
                                                                </div>
                                                                {showReadReceipt ? (
                                                                    <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-white-dark">
                                                                        <ChatDeliveryChecks state={receipt} />
                                                                        <span>{deliveryCheckLabel(receipt)}</span>
                                                                    </div>
                                                                ) : null}
                                                            </div>
                                                        </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </>
                                    ) : (
                                        ''
                                    )}
                                </div>
                            </PerfectScrollbar>
                            {reactionPicker ? (
                                <ChatReactionPickerModal
                                    anchor={reactionPicker}
                                    mineByEmoji={mineEmojiMap(pickerMessage?.reactions)}
                                    onClose={closeReactionPicker}
                                    onExpand={() => setReactionPicker((current) => (current ? { ...current, expanded: true } : current))}
                                    onPick={(emoji) => void handlePickReaction(emoji)}
                                />
                            ) : null}
                            <div
                                data-chat-composer=""
                                className="shrink-0 border-t border-white-light px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-[#1b2e4b] sm:px-4"
                            >
                                <div className="flex w-full items-center gap-2 sm:gap-3">
                                    <div className="relative min-w-0 flex-1">
                                        <input
                                            ref={messageInputRef}
                                            className="form-input h-14 min-h-[56px] w-full rounded-[18px] border-0 bg-[#f4f4f4] py-0 text-base focus:outline-none dark:bg-[#1b2e4b] ltr:pl-12 ltr:pr-14 rtl:pl-14 rtl:pr-12"
                                            placeholder="Type a message"
                                            value={textMessage}
                                            onChange={(e: any) => setTextMessage(e.target.value)}
                                            onKeyUp={sendMessageHandle}
                                        />
                                        <button
                                            ref={composerEmojiToggleRef}
                                            type="button"
                                            aria-label="Add emoji"
                                            aria-expanded={composerEmojiOpen}
                                            data-chat-composer-emoji-toggle=""
                                            className="absolute top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full hover:text-primary ltr:left-1 rtl:right-1"
                                            onClick={() => setComposerEmojiOpen((open) => !open)}
                                        >
                                            <IconMoodSmile className="h-6 w-6" />
                                        </button>
                                        {composerHasText ? (
                                            <button
                                                type="button"
                                                aria-label="Send message"
                                                data-chat-composer-send=""
                                                className="absolute top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-[11px] bg-primary text-white transition-colors hover:bg-primary/90 ltr:right-2 rtl:left-2"
                                                onClick={() => sendMessage()}
                                            >
                                                <ChatComposerSendArrowIcon />
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                aria-label="Voice message"
                                                data-chat-composer-mic=""
                                                className="absolute top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center ltr:right-1 rtl:left-1"
                                            >
                                                <ChatComposerMicIcon />
                                            </button>
                                        )}
                                        <ChatComposerEmojiPicker
                                            open={composerEmojiOpen}
                                            anchorRef={composerEmojiToggleRef}
                                            onClose={() => setComposerEmojiOpen(false)}
                                            onPick={insertComposerEmoji}
                                        />
                                    </div>
                                    <div className="hidden shrink-0 items-center space-x-3 rtl:space-x-reverse sm:flex">
                                        <button type="button" className="rounded-md bg-[#f4f4f4] p-2 hover:bg-primary-light hover:text-primary dark:bg-[#1b2e4b]">
                                            <IconDownload />
                                        </button>
                                        <button type="button" className="rounded-md bg-[#f4f4f4] p-2 hover:bg-primary-light hover:text-primary dark:bg-[#1b2e4b]">
                                            <IconCamera />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : (
                        ''
                    )}
                </div>
                </div>
            </div>
        </div>
    );
};

export default ComponentsAppsChat;
