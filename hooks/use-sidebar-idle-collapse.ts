'use client';

import { isAutoCloseNavigation } from '@/lib/navigation/sidebar-shell';
import {
    SIDEBAR_IDLE_ACTIVITY_EVENTS,
    SIDEBAR_PAGE_ACTIVITY_EVENTS,
    SIDEBAR_PAGE_ACTIVITY_THROTTLE_MS,
    initialSidebarIdleState,
    reduceSidebarIdle,
    resolveSidebarIdleTimeoutMs,
    shouldThrottleSidebarPageActivity,
    sidebarIdleDelay,
    type SidebarIdleState,
} from '@/lib/navigation/sidebar-idle';
import { shouldCollapseSidebarFromMainContentTap } from '@/lib/navigation/sidebar-main-content-tap';
import { isEventInsideSidebarNav } from '@/lib/navigation/sidebar-nav-scroll';
import { shouldAllowSidebarHoverExpand, shouldCollapseSidebarOnPageScroll } from '@/lib/navigation/sidebar-scroll-collapse';
import {
    readSidebarViewport,
    sidebarIsDesktopViewport,
    sidebarStartsCollapsedByDefault,
    sidebarSupportsSlimStrip,
    sidebarUsesOverlayDrawer,
    type SidebarViewport,
} from '@/lib/navigation/sidebar-viewport';
import { IRootState } from '@/store';
import { openSidebar, resetToggleSidebar } from '@/store/themeConfigSlice';
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { useDispatch, useSelector } from 'react-redux';

function syncReduxSidebar(expanded: boolean, dispatch: ReturnType<typeof useDispatch>) {
    if (expanded) {
        dispatch(openSidebar());
    } else {
        dispatch(resetToggleSidebar());
    }
}

function viewportFromWindow(): SidebarViewport {
    return readSidebarViewport();
}

export function useSidebarIdleCollapse(sidebarRef: RefObject<HTMLElement | null>) {
    const dispatch = useDispatch();
    const hideLeftNav = useSelector((state: IRootState) => state.themeConfig.hideLeftNav);
    const menu = useSelector((state: IRootState) => state.themeConfig.menu);
    const sidebarOpen = useSelector((state: IRootState) => state.themeConfig.sidebar);
    const sidebarIdleSeconds = useSelector((state: IRootState) => state.themeConfig.sidebarIdleSeconds);
    const idleState = useRef<SidebarIdleState>(initialSidebarIdleState(0));
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const bootstrapped = useRef(false);
    const prevSidebarOpen = useRef(sidebarOpen);
    const lastPageActivityRef = useRef(0);
    const manualCollapseGuardUntilRef = useRef(0);
    const manualPinnedCollapsedRef = useRef(false);
    const autoCloseEnabled = isAutoCloseNavigation(menu);

    const timeoutMs = useCallback(() => resolveSidebarIdleTimeoutMs(undefined, sidebarIdleSeconds), [sidebarIdleSeconds]);

    const clearTimer = useCallback(() => {
        if (timerRef.current != null) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }
    }, []);

    const armTimer = useCallback(() => {
        if (!autoCloseEnabled) {
            clearTimer();
            return;
        }
        clearTimer();
        const delay = sidebarIdleDelay(idleState.current, Date.now(), timeoutMs());
        if (delay == null) {
            return;
        }
        timerRef.current = setTimeout(() => {
            const now = Date.now();
            const ms = timeoutMs();
            const stepped = reduceSidebarIdle(idleState.current, { type: 'tick', at: now }, ms);
            idleState.current = stepped.state;
            if (stepped.state.phase === 'collapsed') {
                syncReduxSidebar(false, dispatch);
            }
            if (stepped.armTimer) {
                armTimer();
            }
        }, delay);
    }, [autoCloseEnabled, clearTimer, dispatch, timeoutMs]);

    const noteExpanded = useCallback(() => {
        const at = Date.now();
        idleState.current = { ...idleState.current, phase: 'expanded', lastActivityAt: at };
        if (autoCloseEnabled) {
            armTimer();
        }
    }, [armTimer, autoCloseEnabled]);

    const noteCollapsed = useCallback(() => {
        idleState.current = { ...idleState.current, phase: 'collapsed' };
        clearTimer();
    }, [clearTimer]);

    const applyIdleEvent = useCallback(
        (event: Parameters<typeof reduceSidebarIdle>[1]) => {
            if (!autoCloseEnabled) {
                return;
            }
            const ms = timeoutMs();
            const stepped = reduceSidebarIdle(idleState.current, event, ms);
            idleState.current = stepped.state;
            const viewport = viewportFromWindow();
            if (sidebarSupportsSlimStrip(viewport) || sidebarUsesOverlayDrawer(viewport)) {
                if (stepped.state.phase === 'expanded') {
                    syncReduxSidebar(true, dispatch);
                } else if (stepped.state.phase === 'collapsed') {
                    syncReduxSidebar(false, dispatch);
                }
            }
            if (stepped.armTimer) {
                armTimer();
            } else {
                clearTimer();
            }
        },
        [armTimer, autoCloseEnabled, clearTimer, dispatch, timeoutMs],
    );

    useEffect(() => {
        bootstrapped.current = false;
    }, [menu]);

    useEffect(() => {
        if (!autoCloseEnabled || bootstrapped.current || hideLeftNav || menu === 'horizontal') {
            return;
        }
        const viewport = viewportFromWindow();
        if (sidebarStartsCollapsedByDefault(viewport)) {
            dispatch(resetToggleSidebar());
            idleState.current = initialSidebarIdleState(Date.now(), 'collapsed');
        } else if (sidebarIsDesktopViewport(viewport)) {
            dispatch(openSidebar());
            idleState.current = initialSidebarIdleState(Date.now(), 'expanded');
            armTimer();
        } else {
            dispatch(resetToggleSidebar());
            idleState.current = initialSidebarIdleState(Date.now(), 'collapsed');
        }
        bootstrapped.current = true;
    }, [armTimer, autoCloseEnabled, dispatch, hideLeftNav, menu]);

    useEffect(() => {
        if (!autoCloseEnabled) {
            clearTimer();
            return;
        }
        if (sidebarOpen && !prevSidebarOpen.current) {
            noteExpanded();
        } else if (!sidebarOpen && prevSidebarOpen.current) {
            noteCollapsed();
        }
        prevSidebarOpen.current = sidebarOpen;
    }, [autoCloseEnabled, clearTimer, noteCollapsed, noteExpanded, sidebarOpen]);

    useEffect(() => {
        if (autoCloseEnabled && sidebarOpen && idleState.current.phase === 'expanded') {
            armTimer();
        }
    }, [armTimer, autoCloseEnabled, sidebarIdleSeconds, sidebarOpen]);

    useEffect(() => {
        if (!autoCloseEnabled || hideLeftNav || menu === 'horizontal') {
            return;
        }

        const onPageActivity = () => {
            if (idleState.current.phase !== 'expanded') {
                return;
            }
            const at = Date.now();
            if (shouldThrottleSidebarPageActivity(at, lastPageActivityRef.current)) {
                return;
            }
            lastPageActivityRef.current = at;
            applyIdleEvent({ type: 'activity', at });
        };

        for (const eventName of SIDEBAR_PAGE_ACTIVITY_EVENTS) {
            if (eventName === 'scroll') {
                window.addEventListener(eventName, onPageActivity, { capture: true, passive: true });
                document.addEventListener(eventName, onPageActivity, { capture: true, passive: true });
            } else {
                window.addEventListener(eventName, onPageActivity, { capture: true, passive: true });
            }
        }

        return () => {
            for (const eventName of SIDEBAR_PAGE_ACTIVITY_EVENTS) {
                if (eventName === 'scroll') {
                    window.removeEventListener(eventName, onPageActivity, { capture: true });
                    document.removeEventListener(eventName, onPageActivity, { capture: true });
                } else {
                    window.removeEventListener(eventName, onPageActivity, { capture: true });
                }
            }
        };
    }, [applyIdleEvent, autoCloseEnabled, hideLeftNav, menu]);

    useEffect(() => {
        const node = sidebarRef.current;
        if (!node || !autoCloseEnabled || hideLeftNav || menu === 'horizontal') {
            return;
        }

        const onActivity = () => {
            if (idleState.current.phase !== 'expanded') {
                return;
            }
            applyIdleEvent({ type: 'activity', at: Date.now() });
        };
        const onEnter = () => {
            const at = Date.now();
            if (at < manualCollapseGuardUntilRef.current) {
                return;
            }
            if (!shouldAllowSidebarHoverExpand(manualPinnedCollapsedRef.current)) {
                return;
            }
            applyIdleEvent({ type: 'pointer-enter', at });
            const viewport = viewportFromWindow();
            if (sidebarSupportsSlimStrip(viewport) && idleState.current.phase === 'collapsed') {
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
        };
    }, [applyIdleEvent, autoCloseEnabled, hideLeftNav, menu, sidebarRef]);

    useEffect(() => {
        if (hideLeftNav || menu === 'horizontal') {
            return;
        }
        const main = document.querySelector('.main-content');
        if (!main) {
            return;
        }
        const onMainPointerDown = (event: Event) => {
            if (
                !shouldCollapseSidebarFromMainContentTap({
                    sidebarOpen,
                    hideLeftNav,
                    menu,
                    eventTarget: event.target,
                })
            ) {
                return;
            }
            manualPinnedCollapsedRef.current = true;
            manualCollapseGuardUntilRef.current = Date.now() + 300;
            if (autoCloseEnabled) {
                applyIdleEvent({ type: 'collapse', at: Date.now() });
            }
            syncReduxSidebar(false, dispatch);
        };
        main.addEventListener('pointerdown', onMainPointerDown);
        return () => main.removeEventListener('pointerdown', onMainPointerDown);
    }, [applyIdleEvent, autoCloseEnabled, dispatch, hideLeftNav, menu, sidebarOpen]);

    useEffect(() => {
        if (!autoCloseEnabled || hideLeftNav || menu === 'horizontal') {
            return;
        }

        const onScrollLike = (event: Event) => {
            if (
                !shouldCollapseSidebarOnPageScroll({
                    autoCloseEnabled,
                    sidebarExpanded: sidebarOpen,
                    manualPinnedCollapsed: manualPinnedCollapsedRef.current,
                    eventType: event.type,
                    eventTarget: event.target,
                    isInsideSidebarNav: isEventInsideSidebarNav,
                })
            ) {
                return;
            }
            manualPinnedCollapsedRef.current = true;
            manualCollapseGuardUntilRef.current = Date.now() + 500;
            applyIdleEvent({ type: 'collapse', at: Date.now() });
            syncReduxSidebar(false, dispatch);
        };

        for (const eventName of ['scroll', 'wheel', 'touchmove']) {
            window.addEventListener(eventName, onScrollLike, { capture: true, passive: true });
            document.addEventListener(eventName, onScrollLike, { capture: true, passive: true });
        }

        return () => {
            for (const eventName of ['scroll', 'wheel', 'touchmove']) {
                window.removeEventListener(eventName, onScrollLike, { capture: true });
                document.removeEventListener(eventName, onScrollLike, { capture: true });
            }
        };
    }, [applyIdleEvent, autoCloseEnabled, dispatch, hideLeftNav, menu, sidebarOpen]);

    const expandFromStrip = useCallback(() => {
        manualPinnedCollapsedRef.current = false;
        if (!autoCloseEnabled) {
            dispatch(openSidebar());
            return;
        }
        applyIdleEvent({ type: 'expand', at: Date.now() });
    }, [applyIdleEvent, autoCloseEnabled, dispatch]);

    const collapseNow = useCallback(() => {
        manualPinnedCollapsedRef.current = true;
        manualCollapseGuardUntilRef.current = Date.now() + 500;
        if (!autoCloseEnabled) {
            dispatch(resetToggleSidebar());
            return;
        }
        applyIdleEvent({ type: 'collapse', at: Date.now() });
        syncReduxSidebar(false, dispatch);
    }, [applyIdleEvent, autoCloseEnabled, dispatch]);

    return { expandFromStrip, collapseNow, autoCloseEnabled };
}