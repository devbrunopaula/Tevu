'use client';

import {
    SIDEBAR_IDLE_ACTIVITY_EVENTS,
    initialSidebarIdleState,
    readSidebarPinnedFromStorage,
    reduceSidebarIdle,
    resolveSidebarIdleTimeoutMs,
    sidebarIdleDelay,
    writeSidebarPinnedToStorage,
    type SidebarIdleState,
} from '@/lib/navigation/sidebar-idle';
import { sidebarSupportsSlimStrip, sidebarUsesOverlayDrawer } from '@/lib/navigation/sidebar-viewport';
import { IRootState } from '@/store';
import { openSidebar, resetToggleSidebar, setSidebarPinned } from '@/store/themeConfigSlice';
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { useDispatch, useSelector } from 'react-redux';

function syncReduxSidebar(expanded: boolean, dispatch: ReturnType<typeof useDispatch>, overlayMode: boolean) {
    if (overlayMode) {
        if (expanded) {
            dispatch(openSidebar());
        } else {
            dispatch(resetToggleSidebar());
        }
        return;
    }
    if (expanded) {
        dispatch(openSidebar());
    } else {
        dispatch(resetToggleSidebar());
    }
}

export function useSidebarIdleCollapse(sidebarRef: RefObject<HTMLElement | null>) {
    const dispatch = useDispatch();
    const hideLeftNav = useSelector((state: IRootState) => state.themeConfig.hideLeftNav);
    const pinned = useSelector((state: IRootState) => state.themeConfig.sidebarPinned);
    const menu = useSelector((state: IRootState) => state.themeConfig.menu);
    const idleState = useRef<SidebarIdleState>(initialSidebarIdleState(0));
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const bootstrapped = useRef(false);

    const clearTimer = useCallback(() => {
        if (timerRef.current != null) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }
    }, []);

    const armTimer = useCallback(() => {
        clearTimer();
        const timeoutMs = resolveSidebarIdleTimeoutMs();
        const delay = sidebarIdleDelay(idleState.current, Date.now(), timeoutMs);
        if (delay == null) {
            return;
        }
        timerRef.current = setTimeout(() => {
            const now = Date.now();
            const stepped = reduceSidebarIdle(idleState.current, { type: 'tick', at: now }, timeoutMs);
            idleState.current = stepped.state;
            const width = window.innerWidth;
            if (stepped.state.phase === 'collapsed' && sidebarSupportsSlimStrip(width) && !hideLeftNav && menu !== 'horizontal') {
                syncReduxSidebar(false, dispatch, sidebarUsesOverlayDrawer(width));
            }
            if (stepped.armTimer) {
                armTimer();
            }
        }, delay);
    }, [clearTimer, dispatch, hideLeftNav, menu]);

    const applyIdleEvent = useCallback(
        (event: Parameters<typeof reduceSidebarIdle>[1]) => {
            const timeoutMs = resolveSidebarIdleTimeoutMs();
            const stepped = reduceSidebarIdle(idleState.current, event, timeoutMs);
            idleState.current = stepped.state;
            const width = window.innerWidth;
            const canSlim = sidebarSupportsSlimStrip(width) && !hideLeftNav && menu !== 'horizontal';
            if (canSlim) {
                if (stepped.state.phase === 'expanded') {
                    syncReduxSidebar(true, dispatch, sidebarUsesOverlayDrawer(width));
                } else if (stepped.state.phase === 'collapsed') {
                    syncReduxSidebar(false, dispatch, sidebarUsesOverlayDrawer(width));
                }
            }
            if (stepped.armTimer) {
                armTimer();
            } else {
                clearTimer();
            }
        },
        [armTimer, clearTimer, dispatch, hideLeftNav, menu],
    );

    useEffect(() => {
        const pinnedOnBoot = readSidebarPinnedFromStorage();
        dispatch(setSidebarPinned(pinnedOnBoot));
        idleState.current = initialSidebarIdleState(Date.now(), pinnedOnBoot);
    }, [dispatch]);

    useEffect(() => {
        idleState.current = { ...idleState.current, pinned };
        if (pinned) {
            applyIdleEvent({ type: 'expand', at: Date.now() });
        }
    }, [applyIdleEvent, pinned]);

    useEffect(() => {
        if (bootstrapped.current || hideLeftNav || menu === 'horizontal') {
            return;
        }
        const width = window.innerWidth;
        if (sidebarSupportsSlimStrip(width)) {
            idleState.current = { ...idleState.current, phase: 'expanded', lastActivityAt: Date.now() };
            dispatch(openSidebar());
            armTimer();
        } else {
            dispatch(resetToggleSidebar());
            idleState.current = { ...idleState.current, phase: 'collapsed' };
        }
        bootstrapped.current = true;
    }, [armTimer, dispatch, hideLeftNav, menu]);

    useEffect(() => {
        const node = sidebarRef.current;
        if (!node || hideLeftNav || menu === 'horizontal') {
            return;
        }

        const onActivity = () => applyIdleEvent({ type: 'activity', at: Date.now() });
        const onEnter = () => {
            const at = Date.now();
            applyIdleEvent({ type: 'pointer-enter', at });
            const width = window.innerWidth;
            if (sidebarSupportsSlimStrip(width) && idleState.current.phase === 'collapsed') {
                applyIdleEvent({ type: 'expand', at });
            }
        };
        const onLeave = () => applyIdleEvent({ type: 'pointer-leave', at: Date.now() });

        for (const eventName of SIDEBAR_IDLE_ACTIVITY_EVENTS) {
            node.addEventListener(eventName, onActivity);
        }
        node.addEventListener('pointerenter', onEnter);
        node.addEventListener('pointerleave', onLeave);

        return () => {
            for (const eventName of SIDEBAR_IDLE_ACTIVITY_EVENTS) {
                node.removeEventListener(eventName, onActivity);
            }
            node.removeEventListener('pointerenter', onEnter);
            node.removeEventListener('pointerleave', onLeave);
            clearTimer();
        };
    }, [applyIdleEvent, clearTimer, hideLeftNav, menu, sidebarRef]);

    const togglePin = useCallback(() => {
        const next = !pinned;
        dispatch(setSidebarPinned(next));
        writeSidebarPinnedToStorage(next);
        applyIdleEvent({ type: 'set-pinned', pinned: next, at: Date.now() });
    }, [applyIdleEvent, dispatch, pinned]);

    const expandFromStrip = useCallback(() => {
        applyIdleEvent({ type: 'expand', at: Date.now() });
    }, [applyIdleEvent]);

    const collapseNow = useCallback(() => {
        if (pinned) {
            return;
        }
        applyIdleEvent({ type: 'collapse', at: Date.now() });
        const width = window.innerWidth;
        syncReduxSidebar(false, dispatch, sidebarUsesOverlayDrawer(width));
    }, [applyIdleEvent, dispatch, pinned]);

    return { togglePin, expandFromStrip, collapseNow, pinned };
}