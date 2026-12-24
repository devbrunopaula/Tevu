'use client';

import IconRefresh from '@/components/icon/icon-refresh';
import { PTR_THRESHOLD_DAMPED_PX, PullToRefreshController, pullProgress } from '@/lib/pull-to-refresh';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';

export type PullToRefreshProps = {
    onRefresh?: () => void;
};

export default function PullToRefresh({ onRefresh = () => window.location.reload() }: PullToRefreshProps) {
    const [pullDistance, setPullDistance] = useState(0);
    const [refreshing, setRefreshing] = useState(false);
    const controllerRef = useRef<PullToRefreshController | null>(null);

    useEffect(() => {
        const controller = new PullToRefreshController({
            onPullDistanceChange: setPullDistance,
            onRefreshingChange: setRefreshing,
            onRefresh,
        });
        controllerRef.current = controller;

        const onTouchStart = (event: TouchEvent) => {
            controller.onTouchStart(event);
        };
        const onTouchMove = (event: TouchEvent) => {
            controller.onTouchMove(event);
        };
        const onTouchEnd = () => {
            controller.onTouchEnd();
        };
        const onTouchCancel = () => {
            controller.onTouchCancel();
        };

        window.addEventListener('touchstart', onTouchStart, { passive: true });
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd, { passive: true });
        window.addEventListener('touchcancel', onTouchCancel, { passive: true });

        return () => {
            window.removeEventListener('touchstart', onTouchStart);
            window.removeEventListener('touchmove', onTouchMove);
            window.removeEventListener('touchend', onTouchEnd);
            window.removeEventListener('touchcancel', onTouchCancel);
            controllerRef.current = null;
        };
    }, [onRefresh]);

    const visible = pullDistance > 0 || refreshing;
    const ready = !refreshing && pullDistance >= PTR_THRESHOLD_DAMPED_PX;
    const progress = refreshing ? 1 : pullProgress(pullDistance);
    const label = refreshing ? 'Refreshing…' : ready ? 'Release to refresh' : 'Pull to refresh';

    if (!visible) {
        return null;
    }

    return (
        <div
            className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center pt-[max(env(safe-area-inset-top,0px),0.25rem)]"
            aria-hidden={!visible}
            data-pull-to-refresh=""
        >
            <div
                className={clsx(
                    'pull-to-refresh-pill flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-sm transition-[border-color,color,background-color] duration-150',
                    ready || refreshing
                        ? 'border-[#2889FE]/40 bg-[#2889FE]/10 text-[#2889FE] dark:border-[#2889FE]/50 dark:bg-[#2889FE]/15'
                        : 'border-white-dark/15 bg-white/90 text-[#0e1726] dark:border-[#1b2e4b] dark:bg-[#0e1726]/90 dark:text-white-light',
                )}
                style={
                    {
                        '--ptr-offset': `${pullDistance}px`,
                        '--ptr-progress': String(progress),
                    } as React.CSSProperties
                }
            >
                <span
                    className={clsx('inline-flex shrink-0', refreshing ? '' : 'pull-to-refresh-icon')}
                    style={refreshing ? undefined : ({ '--ptr-icon-rotate': `${progress * 320}deg` } as React.CSSProperties)}
                >
                    <IconRefresh
                        className={clsx('h-4 w-4', refreshing ? 'animate-spin' : ready ? 'text-[#2889FE]' : 'text-current')}
                    />
                </span>
                <span>{label}</span>
            </div>
        </div>
    );
}