'use client';

import { CHAT_REACTION_COMPACT, CHAT_REACTION_FACES, CHAT_REACTION_GESTURES, CHAT_REACTION_LONG_PRESS_MS } from '@/lib/chat/reactions';
import type { MessageReactionsView } from '@/lib/chat/view';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

const PICKER_SHADOW = 'shadow-[0px_2px_2px_#0d142614,0px_8px_12px_#0d142629]';
const BADGE_SHADOW = 'shadow-[0px_2px_8px_0px_#0d142629]';

export type ReactionPickerAnchor = {
    messageId: string;
    rect: DOMRect;
    expanded: boolean;
};

function clampPickerLeft(left: number, width: number, viewportWidth: number): number {
    const margin = 8;
    const maxLeft = viewportWidth - width - margin;
    return Math.min(Math.max(margin, left), Math.max(margin, maxLeft));
}

export function ChatReactionBadge({
    outgoing,
    reactions,
    onToggle,
}: {
    outgoing: boolean;
    reactions: MessageReactionsView;
    onToggle: () => void;
}) {
    const grouped = reactions.showCount;
    const overlap = grouped ? '-mt-[2px]' : '-mt-[3.5px]';
    const horizontal = outgoing ? 'ml-0' : 'ml-[3px]';
    const emojiSize = grouped ? 'text-[12px] leading-none' : 'text-[13px] leading-none';

    return (
        <button
            type="button"
            data-chat-reaction-badge=""
            data-chat-reaction-count={grouped ? String(reactions.total) : undefined}
            aria-label={grouped ? `${reactions.total} reactions` : `Reaction ${reactions.badgeEmojis[0] ?? ''}`}
            onClick={(event) => {
                event.stopPropagation();
                onToggle();
            }}
            className={`relative z-10 inline-flex h-[21px] shrink-0 items-center gap-[2px] rounded-full border border-[#E2E8F0] bg-white px-1.5 py-[3px] ${BADGE_SHADOW} dark:border-white/10 dark:bg-[#1b2e4b] ${overlap} ${horizontal}`}
        >
            {reactions.badgeEmojis.map((emoji) => (
                <span key={emoji} className={`${emojiSize} select-none`} aria-hidden="true">
                    {emoji}
                </span>
            ))}
            {grouped ? <span className="text-[10px] font-bold leading-none text-[#888EA8] dark:text-white-dark">{reactions.total}</span> : null}
        </button>
    );
}

function EmojiPickerButton({
    emoji,
    active,
    onPick,
    label,
}: {
    emoji?: string;
    active?: boolean;
    onPick: () => void;
    label: string;
}) {
    const isPlus = emoji === undefined;
    return (
        <button
            type="button"
            aria-label={label}
            data-chat-reaction-emoji={emoji ?? '+'}
            data-chat-reaction-active={active ? 'true' : undefined}
            onClick={(event) => {
                event.stopPropagation();
                onPick();
            }}
            className={`grid h-10 w-10 shrink-0 place-content-center rounded-xl text-2xl transition-colors ${
                isPlus ? 'bg-[#eef2fe] text-lg font-semibold text-primary' : active ? 'bg-[#ede9fe]' : 'bg-[#f3f4f6] dark:bg-white/10'
            }`}
        >
            {isPlus ? '+' : emoji}
        </button>
    );
}

export function ChatReactionPickerModal({
    anchor,
    mineByEmoji,
    onClose,
    onPick,
    onExpand,
}: {
    anchor: ReactionPickerAnchor;
    mineByEmoji: ReadonlyMap<string, boolean>;
    onClose: () => void;
    onPick: (emoji: string) => void;
    onExpand: () => void;
}) {
    const titleId = useId();
    const panelRef = useRef<HTMLDivElement>(null);
    const width = anchor.expanded ? 320 : 326;
    const left = clampPickerLeft(anchor.rect.left + anchor.rect.width / 2 - width / 2, width, typeof window !== 'undefined' ? window.innerWidth : width);
    const top = Math.max(8, anchor.rect.top - (anchor.expanded ? 220 : 72));

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <>
            <button
                type="button"
                aria-label="Close reaction picker"
                data-chat-reaction-backdrop=""
                className="fixed inset-0 z-40 bg-white/30 backdrop-blur-[5px] dark:bg-black/35"
                onClick={onClose}
            />
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                data-chat-reaction-picker=""
                data-chat-reaction-expanded={anchor.expanded ? 'true' : 'false'}
                className={`fixed z-50 rounded-[20px] bg-white p-2 dark:bg-[#0e1726] ${PICKER_SHADOW}`}
                style={{ left, top, width }}
            >
                <p id={titleId} className="sr-only">
                    {anchor.expanded ? 'Choose a reaction' : 'Quick reactions'}
                </p>
                {!anchor.expanded ? (
                    <div className="flex items-center gap-1">
                        {CHAT_REACTION_COMPACT.map((emoji) => (
                            <EmojiPickerButton key={emoji} emoji={emoji} active={mineByEmoji.get(emoji)} label={`React with ${emoji}`} onPick={() => onPick(emoji)} />
                        ))}
                        <EmojiPickerButton label="More emojis" onPick={onExpand} />
                    </div>
                ) : (
                    <div className="space-y-3 px-1 py-1">
                        <section data-chat-reaction-segment="faces">
                            <p className="mb-2 text-xs font-semibold text-white-dark">Faces &amp; Reactions</p>
                            <div className="grid grid-cols-8 gap-1">
                                {CHAT_REACTION_FACES.map((emoji) => (
                                    <button
                                        key={emoji}
                                        type="button"
                                        data-chat-reaction-emoji={emoji}
                                        data-chat-reaction-active={mineByEmoji.get(emoji) ? 'true' : undefined}
                                        className={`grid h-9 w-9 place-content-center rounded-lg text-xl ${mineByEmoji.get(emoji) ? 'bg-[#ede9fe]' : 'bg-[#f3f4f6] dark:bg-white/10'}`}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onPick(emoji);
                                        }}
                                    >
                                        {emoji}
                                    </button>
                                ))}
                            </div>
                        </section>
                        <section data-chat-reaction-segment="gestures">
                            <p className="mb-2 text-xs font-semibold text-white-dark">Gestures &amp; Work</p>
                            <div className="grid grid-cols-8 gap-1">
                                {CHAT_REACTION_GESTURES.map((emoji) => (
                                    <button
                                        key={emoji}
                                        type="button"
                                        data-chat-reaction-emoji={emoji}
                                        data-chat-reaction-active={mineByEmoji.get(emoji) ? 'true' : undefined}
                                        className={`grid h-9 w-9 place-content-center rounded-lg text-xl ${mineByEmoji.get(emoji) ? 'bg-[#ede9fe]' : 'bg-[#f3f4f6] dark:bg-white/10'}`}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onPick(emoji);
                                        }}
                                    >
                                        {emoji}
                                    </button>
                                ))}
                            </div>
                        </section>
                    </div>
                )}
            </div>
        </>
    );
}

export function useMessageReactionTriggers(input: {
    onOpen: (messageId: string, rect: DOMRect) => void;
    disabled?: boolean;
}) {
    const longPressRef = useRef<{ id: string | null; timer: number | null; x: number; y: number }>({ id: null, timer: null, x: 0, y: 0 });

    const clearLongPress = useCallback(() => {
        const state = longPressRef.current;
        if (state.timer !== null) {
            window.clearTimeout(state.timer);
        }
        longPressRef.current = { id: null, timer: null, x: 0, y: 0 };
    }, []);

    const bindBubble = useCallback(
        (messageId: string) => ({
            onTouchStart: (event: React.TouchEvent) => {
                if (input.disabled) {
                    return;
                }
                const touch = event.touches[0];
                if (!touch) {
                    return;
                }
                clearLongPress();
                const target = event.currentTarget as HTMLElement;
                longPressRef.current = {
                    id: messageId,
                    timer: window.setTimeout(() => {
                        input.onOpen(messageId, target.getBoundingClientRect());
                        clearLongPress();
                    }, CHAT_REACTION_LONG_PRESS_MS),
                    x: touch.clientX,
                    y: touch.clientY,
                };
            },
            onTouchMove: (event: React.TouchEvent) => {
                const touch = event.touches[0];
                const state = longPressRef.current;
                if (!touch || !state.id) {
                    return;
                }
                const moved = Math.hypot(touch.clientX - state.x, touch.clientY - state.y);
                if (moved > 12) {
                    clearLongPress();
                }
            },
            onTouchEnd: clearLongPress,
            onTouchCancel: clearLongPress,
            onContextMenu: (event: React.MouseEvent) => {
                if (input.disabled) {
                    return;
                }
                event.preventDefault();
                const target = event.currentTarget as HTMLElement;
                input.onOpen(messageId, target.getBoundingClientRect());
            },
        }),
        [clearLongPress, input],
    );

    return { bindBubble, clearLongPress };
}

export function ChatReactionTriggerButton({
    visible,
    onOpen,
}: {
    visible: boolean;
    onOpen: (rect: DOMRect) => void;
}) {
    return (
        <button
            type="button"
            data-chat-reaction-trigger=""
            aria-label="Add reaction"
            className={`grid h-8 w-8 shrink-0 place-content-center rounded-full text-white-dark transition-opacity hover:text-primary ${visible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
            onClick={(event) => {
                event.stopPropagation();
                const node = event.currentTarget;
                onOpen(node.getBoundingClientRect());
            }}
        >
            <span className="text-lg leading-none" aria-hidden="true">
                ☺
            </span>
        </button>
    );
}

export function mineEmojiMap(reactions: MessageReactionsView | undefined): Map<string, boolean> {
    const map = new Map<string, boolean>();
    for (const item of reactions?.items ?? []) {
        if (item.mine) {
            map.set(item.emoji, true);
        }
    }
    return map;
}