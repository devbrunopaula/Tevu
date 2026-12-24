'use client';

import IconCircleCheck from '@/components/icon/icon-circle-check';
import IconInfoCircle from '@/components/icon/icon-info-circle';
import IconInfoTriangle from '@/components/icon/icon-info-triangle';
import IconX from '@/components/icon/icon-x';
import IconXCircle from '@/components/icon/icon-x-circle';
import { dismissToast, getToastSnapshot, pauseToast, resumeToast, subscribeToasts, type ToastRecord, type ToastVariant } from '@/lib/ui/toast';
import clsx from 'clsx';
import { useSyncExternalStore } from 'react';

const VARIANT_STYLES: Record<
    ToastVariant,
    { panel: string; icon: string; Icon: typeof IconCircleCheck }
> = {
    success: {
        panel: 'border-success/30 bg-success-light text-success dark:border-success/40 dark:bg-success-dark-light dark:text-success',
        icon: 'text-success',
        Icon: IconCircleCheck,
    },
    error: {
        panel: 'border-danger/30 bg-danger-light text-danger dark:border-danger/40 dark:bg-danger-dark-light dark:text-danger',
        icon: 'text-danger',
        Icon: IconXCircle,
    },
    warning: {
        panel: 'border-warning/30 bg-warning-light text-warning dark:border-warning/40 dark:bg-warning-dark-light dark:text-warning',
        icon: 'text-warning',
        Icon: IconInfoTriangle,
    },
    info: {
        panel: 'border-[#2889FE]/30 bg-[#2889FE]/5 text-[#0F2B5B] dark:border-[#2889FE]/40 dark:bg-[#2889FE]/10 dark:text-white-light',
        icon: 'text-[#2889FE]',
        Icon: IconInfoCircle,
    },
};

function ToastItemView({ record }: { record: ToastRecord }) {
    const { panel, icon, Icon } = VARIANT_STYLES[record.variant];
    const isError = record.variant === 'error';

    return (
        <div
            role={isError ? 'alert' : 'status'}
            aria-live={isError ? 'assertive' : 'polite'}
            className={clsx(
                'tevu-toast-item pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-md border px-4 py-3 shadow-lg dark:shadow-none',
                panel,
            )}
            data-toast-variant={record.variant}
            onPointerDown={() => pauseToast(record.id)}
            onPointerUp={() => resumeToast(record.id)}
            onPointerCancel={() => resumeToast(record.id)}
            onPointerLeave={() => resumeToast(record.id)}
        >
            <Icon className={clsx('mt-0.5 h-5 w-5 shrink-0', icon)} aria-hidden />
            <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">{record.message}</p>
            <button
                type="button"
                className="shrink-0 rounded p-0.5 opacity-70 transition hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(record.id)}
            >
                <IconX className="h-4 w-4" />
            </button>
        </div>
    );
}

export function TevuToastHost() {
    const toasts = useSyncExternalStore(subscribeToasts, getToastSnapshot, getToastSnapshot);

    return (
        <div
            className="tevu-toast-host pointer-events-none fixed z-[70] flex max-h-[min(100dvh,100vh)] flex-col items-center gap-2 overflow-hidden p-0 top-16 left-4 right-4 md:top-4 md:left-auto md:right-4 md:w-full md:max-w-sm md:items-end"
            aria-label="Notifications"
        >
            {toasts.map((record) => (
                <ToastItemView key={record.id} record={record} />
            ))}
        </div>
    );
}