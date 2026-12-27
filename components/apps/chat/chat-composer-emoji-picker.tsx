'use client';

import { COMPOSER_EMOJI_CATEGORIES } from '@/lib/chat/composer-emoji';
import {
    COMPOSER_EMOJI_PICKER_HEIGHT,
    COMPOSER_EMOJI_PICKER_WIDTH,
    composerEmojiPickerLeft,
    composerEmojiPickerTop,
} from '@/lib/chat/composer-emoji-picker-position';
import { measureReactionPickerMinLeft, REACTION_PICKER_EDGE_MARGIN } from '@/lib/chat/reaction-picker-position';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const PICKER_SHADOW = 'shadow-[0px_2px_2px_#0d142614,0px_8px_12px_#0d142629]';

export function ChatComposerEmojiPicker({
    open,
    anchorRef,
    onClose,
    onPick,
}: {
    open: boolean;
    anchorRef: React.RefObject<HTMLElement | null>;
    onClose: () => void;
    onPick: (emoji: string) => void;
}) {
    const titleId = useId();
    const panelRef = useRef<HTMLDivElement>(null);
    const [portaled, setPortaled] = useState(false);
    const [categoryId, setCategoryId] = useState(COMPOSER_EMOJI_CATEGORIES[0]?.id ?? 'smileys');
    const [layout, setLayout] = useState(() => ({
        anchorRect: new DOMRect(0, 0, 0, 0),
        minLeft: REACTION_PICKER_EDGE_MARGIN,
        viewportWidth: typeof window !== 'undefined' ? window.innerWidth : COMPOSER_EMOJI_PICKER_WIDTH,
    }));

    const syncLayout = useCallback(() => {
        if (typeof window === 'undefined' || typeof document === 'undefined') {
            return;
        }
        const anchor = anchorRef.current;
        const rect = anchor ? anchor.getBoundingClientRect() : new DOMRect(0, 0, 0, 0);
        setLayout({
            anchorRect: rect,
            minLeft: measureReactionPickerMinLeft(document),
            viewportWidth: window.innerWidth,
        });
    }, [anchorRef]);

    useEffect(() => {
        setPortaled(true);
    }, []);

    useEffect(() => {
        if (!open) {
            return;
        }
        syncLayout();
    }, [open, syncLayout]);

    useEffect(() => {
        if (!open || typeof window === 'undefined') {
            return;
        }
        const onViewportChange = () => {
            syncLayout();
            window.requestAnimationFrame(syncLayout);
        };
        const onOrientationChange = () => {
            onViewportChange();
            window.setTimeout(syncLayout, 100);
        };

        window.addEventListener('resize', onViewportChange);
        window.addEventListener('orientationchange', onOrientationChange);
        const visualViewport = window.visualViewport;
        visualViewport?.addEventListener('resize', onViewportChange);
        visualViewport?.addEventListener('scroll', onViewportChange);
        return () => {
            window.removeEventListener('resize', onViewportChange);
            window.removeEventListener('orientationchange', onOrientationChange);
            visualViewport?.removeEventListener('resize', onViewportChange);
            visualViewport?.removeEventListener('scroll', onViewportChange);
        };
    }, [open, syncLayout]);

    useEffect(() => {
        if (!open) {
            return;
        }
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    const category = COMPOSER_EMOJI_CATEGORIES.find((item) => item.id === categoryId) ?? COMPOSER_EMOJI_CATEGORIES[0];
    const left = composerEmojiPickerLeft(layout.anchorRect.left, COMPOSER_EMOJI_PICKER_WIDTH, layout.viewportWidth, layout.minLeft);
    const top = composerEmojiPickerTop(layout.anchorRect.top);

    if (!open || !portaled || typeof document === 'undefined') {
        return null;
    }

    const layer = (
        <>
            <button
                type="button"
                aria-label="Close emoji picker"
                data-chat-composer-emoji-backdrop=""
                className="fixed inset-0 z-[60] bg-transparent"
                onClick={onClose}
            />
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                data-chat-composer-emoji-picker=""
                className={`fixed z-[70] flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-[#0e1726] ${PICKER_SHADOW}`}
                style={{ left, top, width: COMPOSER_EMOJI_PICKER_WIDTH, height: COMPOSER_EMOJI_PICKER_HEIGHT }}
            >
                <p id={titleId} className="sr-only">
                    Insert emoji
                </p>
                <div className="flex shrink-0 gap-1 border-b border-[#e0e6ed] px-2 pt-2 dark:border-white/10" role="tablist" aria-label="Emoji categories">
                    {COMPOSER_EMOJI_CATEGORIES.map((item) => {
                        const selected = item.id === category?.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                data-chat-composer-emoji-tab={item.id}
                                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                    selected ? 'bg-primary/10 text-primary' : 'text-white-dark hover:bg-[#f4f4f4] dark:hover:bg-white/10'
                                }`}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    setCategoryId(item.id);
                                }}
                            >
                                {item.label}
                            </button>
                        );
                    })}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                    <div className="grid grid-cols-8 gap-1">
                        {(category?.emojis ?? []).map((emoji) => (
                            <button
                                key={emoji}
                                type="button"
                                data-chat-composer-emoji={emoji}
                                aria-label={`Insert ${emoji}`}
                                className="grid h-9 w-9 place-content-center rounded-lg text-xl transition-colors hover:bg-[#f3f4f6] dark:hover:bg-white/10"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    onPick(emoji);
                                }}
                            >
                                {emoji}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </>
    );

    return createPortal(layer, document.body);
}