'use client';

import IconArchive from '@/components/icon/icon-archive';
import IconTrashLines from '@/components/icon/icon-trash-lines';
import {
    isMailboxRowArchiveSwipeDisabled,
    isMailboxRowSwipeDisabled,
    mailboxRowSwipeActionStripWidth,
    mailboxRowSwipeOffsetFromDelta,
    mailboxRowSwipeRelease,
    mailboxRowSwipeShowsReleaseToDelete,
    mailboxRowSwipeSnapClosedFromDrag,
    shouldEngageMailboxRowSwipe,
} from '@/lib/mailbox/row-swipe';
import React, { useCallback, useEffect, useRef, useState } from 'react';

type Props = {
    rowId: string;
    selectedTab: string;
    isOpen: boolean;
    onOpen: (rowId: string) => void;
    onClose: () => void;
    onArchive: (rowId: string) => void;
    onDelete: (rowId: string) => void;
    onSelect: () => void;
    children: React.ReactNode;
};

const MailboxSwipeRow = ({ rowId, selectedTab, isOpen, onOpen, onClose, onArchive, onDelete, onSelect, children }: Props) => {
    const swipeDisabled = isMailboxRowSwipeDisabled(selectedTab);
    const allowArchive = !isMailboxRowArchiveSwipeDisabled(selectedTab);
    const hostRef = useRef<HTMLDivElement>(null);
    const touchRef = useRef<{ startX: number; startY: number; dragging: boolean; baseOffset: number } | null>(null);
    const offsetRef = useRef(0);
    const [offsetPx, setOffsetPx] = useState(0);
    const [animating, setAnimating] = useState(false);

    const writeOffset = useCallback((next: number) => {
        offsetRef.current = next;
        setOffsetPx(next);
    }, []);

    useEffect(() => {
        if (!isOpen) {
            setAnimating(true);
            writeOffset(0);
        }
    }, [isOpen, writeOffset]);

    const rowWidth = () => hostRef.current?.clientWidth ?? 390;

    const snapTo = useCallback(
        (next: number) => {
            setAnimating(true);
            writeOffset(next);
            if (next === 0) {
                onClose();
            } else {
                onOpen(rowId);
            }
        },
        [onClose, onOpen, rowId, writeOffset],
    );

    const resetTouch = () => {
        touchRef.current = null;
    };

    const onTouchStart = (event: React.TouchEvent) => {
        if (swipeDisabled) {
            return;
        }
        const touch = event.touches[0];
        if (!touch) {
            return;
        }
        const baseOffset = isOpen ? offsetRef.current : 0;
        touchRef.current = { startX: touch.clientX, startY: touch.clientY, dragging: false, baseOffset };
        setAnimating(false);
        if (!isOpen) {
            onClose();
        }
    };

    const onTouchMove = (event: React.TouchEvent) => {
        if (swipeDisabled) {
            return;
        }
        const touch = event.touches[0];
        const state = touchRef.current;
        if (!touch || !state) {
            return;
        }
        const dx = touch.clientX - state.startX;
        const dy = touch.clientY - state.startY;
        if (!state.dragging) {
            if (!shouldEngageMailboxRowSwipe(dx, dy) && !(isOpen && Math.abs(dx) > 8)) {
                return;
            }
            if (isOpen && !mailboxRowSwipeSnapClosedFromDrag(state.baseOffset, dx) && Math.abs(dx) <= Math.abs(dy)) {
                return;
            }
            state.dragging = true;
        }
        if (event.cancelable) {
            event.preventDefault();
        }
        const width = rowWidth();
        const fromDelta = mailboxRowSwipeOffsetFromDelta(dx, width, allowArchive);
        let combined = state.baseOffset + fromDelta;
        if (state.baseOffset <= 0 && combined > 0 && !allowArchive) {
            combined = 0;
        }
        if (state.baseOffset >= 0 && combined < 0) {
            combined = Math.min(0, combined);
        }
        writeOffset(combined);
    };

    const onTouchEnd = () => {
        if (swipeDisabled) {
            resetTouch();
            return;
        }
        const state = touchRef.current;
        resetTouch();
        if (!state?.dragging) {
            return;
        }
        const width = rowWidth();
        const current = offsetRef.current;
        const release = mailboxRowSwipeRelease(current, width, allowArchive);
        if (release.kind === 'auto-delete') {
            setAnimating(true);
            writeOffset(0);
            onClose();
            onDelete(rowId);
            return;
        }
        if (release.kind === 'snap') {
            snapTo(release.offsetPx);
            return;
        }
        snapTo(0);
    };

    const effectiveOffset = swipeDisabled ? 0 : offsetPx;
    const width = rowWidth();
    const showRelease = mailboxRowSwipeShowsReleaseToDelete(effectiveOffset, width);
    const deleteStripWidth = effectiveOffset < 0 ? mailboxRowSwipeActionStripWidth(effectiveOffset, width) : 0;
    const archiveStripWidth = effectiveOffset > 0 ? mailboxRowSwipeActionStripWidth(effectiveOffset, width) : 0;
    const snappedDelete = isOpen && effectiveOffset <= -32;
    const snappedArchive = isOpen && effectiveOffset >= 32;

    const swipePanelStyle = { '--swipe-x': `${effectiveOffset}px` } as React.CSSProperties;

    return (
        <div ref={hostRef} className="mailbox-row-swipe-host relative min-w-0 max-w-full overflow-hidden touch-pan-y" data-mailbox-swipe-row="">
            {effectiveOffset > 0 && allowArchive ? (
                <div
                    className="mailbox-row-swipe-archive mailbox-row-swipe-action-strip pointer-events-none absolute inset-y-0 left-0 flex items-center justify-center bg-primary text-white"
                    style={{ '--swipe-action-w': `${archiveStripWidth}px` } as React.CSSProperties}
                    aria-hidden
                >
                    <SwipeActionIcon direction="archive" showLabel={archiveStripWidth >= 88} />
                </div>
            ) : null}
            {effectiveOffset < 0 ? (
                <div
                    className="mailbox-row-swipe-delete mailbox-row-swipe-action-strip pointer-events-none absolute inset-y-0 right-0 flex items-center justify-center bg-danger text-white"
                    style={{ '--swipe-action-w': `${deleteStripWidth}px` } as React.CSSProperties}
                    aria-hidden
                >
                    {showRelease ? (
                        <span className="px-3 text-sm font-semibold">Release to delete</span>
                    ) : (
                        <SwipeActionIcon direction="delete" showLabel={deleteStripWidth >= 88} />
                    )}
                </div>
            ) : null}
            {snappedDelete ? (
                <button
                    type="button"
                    className="mailbox-row-swipe-delete-hit absolute inset-y-0 right-0 z-[1] w-[88px] border-0 bg-transparent p-0"
                    aria-label="Delete"
                    onClick={(event) => {
                        event.stopPropagation();
                        snapTo(0);
                        onDelete(rowId);
                    }}
                />
            ) : null}
            {snappedArchive && allowArchive ? (
                <button
                    type="button"
                    className="mailbox-row-swipe-archive-hit absolute inset-y-0 left-0 z-[1] w-[88px] border-0 bg-transparent p-0"
                    aria-label="Archive"
                    onClick={(event) => {
                        event.stopPropagation();
                        snapTo(0);
                        onArchive(rowId);
                    }}
                />
            ) : null}
            <div
                className={`mailbox-row-swipe-panel relative z-[2] min-w-0 max-w-full ${animating ? 'transition-transform duration-200 ease-out' : ''}`}
                style={swipePanelStyle}
                onTouchStart={onTouchStart}
                onTouchMove={onTouchMove}
                onTouchEnd={onTouchEnd}
                onTouchCancel={onTouchEnd}
            >
                <div
                    className="min-w-0 max-w-full"
                    onClick={(event) => {
                        if (isOpen) {
                            event.preventDefault();
                            event.stopPropagation();
                            snapTo(0);
                            return;
                        }
                        onSelect();
                    }}
                >
                    {children}
                </div>
            </div>
        </div>
    );
};

function SwipeActionIcon({ direction, showLabel }: { direction: 'archive' | 'delete'; showLabel: boolean }) {
    const Icon = direction === 'archive' ? IconArchive : IconTrashLines;
    const label = direction === 'archive' ? 'Archive' : 'Delete';
    return (
        <span className="flex flex-col items-center gap-1 text-xs font-semibold">
            <Icon className="h-5 w-5" />
            {showLabel ? label : null}
        </span>
    );
}

export default MailboxSwipeRow;