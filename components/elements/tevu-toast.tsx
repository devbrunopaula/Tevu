'use client';

import IconCircleCheck from '@/components/icon/icon-circle-check';
import IconInfoCircle from '@/components/icon/icon-info-circle';
import IconInfoTriangle from '@/components/icon/icon-info-triangle';
import IconX from '@/components/icon/icon-x';
import IconXCircle from '@/components/icon/icon-x-circle';
import { dismissToast, getToastSnapshot, pauseToast, resumeToast, subscribeToasts, type ToastRecord, type ToastVariant } from '@/lib/ui/toast';
import clsx from 'clsx';
import { useSyncExternalStore } from 'react';

const TOAST_PANEL_BASE =
    'border border-l-4 border-[#e0e6ed] shadow-xl dark:border-[#324667]';

const VARIANT_STYLES: Record<
    ToastVariant,
    { accent: string; icon: string; Icon: typeof IconCircleCheck }
> = {
    success: {
        accent: 'border-l-[#00AB55] dark:border-l-[#34D399]',
        icon: 'text-[#00AB55] dark:text-[#34D399]',
        Icon: IconCircleCheck,
    },
    error: {
        accent: 'border-l-[#E7515A] dark:border-l-[#F87171]',
        icon: 'text-[#E7515A] dark:text-[#F87171]',
        Icon: IconXCircle,
    },
    warning: {
        accent: 'border-l-[#E2A03F] dark:border-l-[#FBBF24]',
        icon: 'text-[#E2A03F] dark:text-[#FBBF24]',
        Icon: IconInfoTriangle,
    },
    info: {
        accent: 'border-l-[#2889FE] dark:border-l-[#2889FE]',
        icon: 'text-[#2889FE] dark:text-[#60A5FA]',
        Icon: IconInfoCircle,
    },
    loading: {
        accent: 'border-l-[#2889FE] dark:border-l-[#2889FE]',
        icon: 'text-[#2889FE] dark:text-[#60A5FA]',
        Icon: IconInfoCircle,
    },
};

function ToastItemView({ record }: { record: ToastRecord }) {
    const isLoading = record.variant === 'loading';
    const { accent, icon, Icon } = VARIANT_STYLES[record.variant];
    const isError = record.variant === 'error';

    return (
        <div
            role={isError ? 'alert' : 'status'}
            aria-live={isError ? 'assertive' : 'polite'}
            className={clsx('tevu-toast-item pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-md px-4 py-3', TOAST_PANEL_BASE, accent)}
            data-toast-variant={record.variant}
            onPointerDown={isLoading ? undefined : () => pauseToast(record.id)}
            onPointerUp={isLoading ? undefined : () => resumeToast(record.id)}
            onPointerCancel={isLoading ? undefined : () => resumeToast(record.id)}
            onPointerLeave={isLoading ? undefined : () => resumeToast(record.id)}
        >
            {isLoading ? (
                <span
                    className="mt-0.5 inline-block h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-[#2889FE]/30 border-t-[#2889FE] dark:border-[#60A5FA]/30 dark:border-t-[#60A5FA]"
                    aria-hidden
                />
            ) : (
                <Icon className={clsx('mt-0.5 h-5 w-5 shrink-0', icon)} aria-hidden />
            )}
            <p className="tevu-toast-message min-w-0 flex-1 text-sm font-semibold leading-snug text-[#0E1726] dark:text-white">{record.message}</p>
            {isLoading ? null : (
                <button
                    type="button"
                    className="tevu-toast-dismiss shrink-0 rounded p-0.5 text-[#506690] transition hover:text-[#0E1726] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2889FE]/40 dark:text-[#e0e6ed] dark:hover:text-white"
                    aria-label="Dismiss notification"
                    onClick={() => dismissToast(record.id)}
                >
                    <IconX className="h-4 w-4" />
                </button>
            )}
        </div>
    );
}

export function TevuToastHost() {
    const toasts = useSyncExternalStore(subscribeToasts, getToastSnapshot, getToastSnapshot);

    return (
        <div
            className="tevu-toast-host pointer-events-none fixed isolate z-[9999] flex max-h-[min(100dvh,100vh)] flex-col items-center gap-2 overflow-hidden p-0 top-16 left-4 right-4 md:top-4 md:left-auto md:right-4 md:w-full md:max-w-sm md:items-end"
            aria-label="Notifications"
        >
            {toasts.map((record) => (
                <ToastItemView key={record.id} record={record} />
            ))}
        </div>
    );
}