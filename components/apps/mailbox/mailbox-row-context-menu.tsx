'use client';

import IconArchive from '@/components/icon/icon-archive';
import IconMailDot from '@/components/icon/icon-mail-dot';
import IconMailOpen from '@/components/icon/icon-mail-open';
import IconTrashLines from '@/components/icon/icon-trash-lines';
import { clampContextMenuPosition } from '@/lib/mailbox/context-menu-position';
import { isMailboxRowArchiveSwipeDisabled } from '@/lib/mailbox/row-swipe';
import React, { useEffect, useLayoutEffect, useRef } from 'react';

export type MailboxRowContextMenuState = {
    rowId: string;
    clientX: number;
    clientY: number;
    isUnread: boolean;
};

type Props = {
    menu: MailboxRowContextMenuState | null;
    selectedTab: string;
    onClose: () => void;
    onArchive: (rowId: string) => void;
    onToggleRead: (rowId: string, markUnread: boolean) => void;
    onDelete: (rowId: string) => void;
};

const MailboxRowContextMenu = ({ menu, selectedTab, onClose, onArchive, onToggleRead, onDelete }: Props) => {
    const panelRef = useRef<HTMLDivElement>(null);
    const positionRef = useRef({ left: menu?.clientX ?? 0, top: menu?.clientY ?? 0 });

    useLayoutEffect(() => {
        if (!menu || typeof window === 'undefined') {
            return;
        }
        const panel = panelRef.current;
        if (!panel) {
            return;
        }
        const rect = panel.getBoundingClientRect();
        const clamped = clampContextMenuPosition(menu.clientX, menu.clientY, rect.width, rect.height, window.innerWidth, window.innerHeight);
        positionRef.current = clamped;
        panel.style.left = `${clamped.left}px`;
        panel.style.top = `${clamped.top}px`;
    }, [menu]);

    useEffect(() => {
        if (!menu) {
            return;
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };
        const onPointerDown = (event: PointerEvent) => {
            const panel = panelRef.current;
            if (panel && event.target instanceof Node && panel.contains(event.target)) {
                return;
            }
            onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('pointerdown', onPointerDown, true);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('pointerdown', onPointerDown, true);
        };
    }, [menu, onClose]);

    if (!menu) {
        return null;
    }

    const showArchive = !isMailboxRowArchiveSwipeDisabled(selectedTab) && selectedTab !== 'trash';

    return (
        <div
            ref={panelRef}
            role="menu"
            data-mailbox-row-context-menu=""
            className="mailbox-row-context-menu fixed z-[35] min-w-[200px] rounded-md border border-white-light bg-white py-1 shadow-[0_4px_24px_rgba(0,0,0,0.12)] dark:border-[#1b2e4b] dark:bg-[#1b2e4b]"
            style={{ left: menu.clientX, top: menu.clientY }}
        >
            {showArchive ? (
                <button
                    type="button"
                    role="menuitem"
                    className="mailbox-row-context-item flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm hover:bg-white-light/60 dark:hover:bg-[#0e1726]/60"
                    onClick={() => {
                        onArchive(menu.rowId);
                        onClose();
                    }}
                >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-primary text-white">
                        <IconArchive className="h-4.5 w-4.5" />
                    </span>
                    Archive
                </button>
            ) : null}
            <button
                type="button"
                role="menuitem"
                className="mailbox-row-context-item flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm hover:bg-white-light/60 dark:hover:bg-[#0e1726]/60"
                onClick={() => {
                    onToggleRead(menu.rowId, !menu.isUnread);
                    onClose();
                }}
            >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-white-light text-white-dark dark:bg-[#0e1726]">
                    {menu.isUnread ? <IconMailOpen className="h-4.5 w-4.5" /> : <IconMailDot className="h-4.5 w-4.5" />}
                </span>
                {menu.isUnread ? 'Mark as Read' : 'Mark as Unread'}
            </button>
            {selectedTab !== 'trash' ? (
                <>
                    <div className="my-1 border-t border-white-light dark:border-[#17263c]" role="separator" />
                    <button
                        type="button"
                        role="menuitem"
                        className="mailbox-row-context-item flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-danger hover:bg-danger/10"
                        onClick={() => {
                            onDelete(menu.rowId);
                            onClose();
                        }}
                    >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-danger text-white">
                            <IconTrashLines className="h-4.5 w-4.5" />
                        </span>
                        Delete
                    </button>
                </>
            ) : null}
        </div>
    );
};

const motionSeparator = () => <div className="my-1 border-t border-white-light dark:border-[#17263c]" role="separator" />;

export default MailboxRowContextMenu;