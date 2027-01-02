'use client';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info' | 'loading';

/** Toasts with this duration stay until dismissed or replaced. */
export const TOAST_PERSISTENT_DURATION_MS = 0;

export type ToastOptions = {
    durationMs?: number;
    id?: string;
};

export type ToastRecord = {
    id: string;
    variant: ToastVariant;
    message: string;
    durationMs: number;
    createdAt: number;
    pausedRemainingMs: number | null;
};

export const TOAST_DEFAULT_DURATION_MS = 3500;
export const TOAST_MAX_VISIBLE = 4;

type ToastListener = (toasts: readonly ToastRecord[]) => void;

let toastStack: ToastRecord[] = [];
const listeners = new Set<ToastListener>();
const dismissTimers = new Map<string, ReturnType<typeof setTimeout>>();

function emit() {
    const snapshot = [...toastStack];
    listeners.forEach((listener) => listener(snapshot));
}

function clearDismissTimer(id: string) {
    const timer = dismissTimers.get(id);
    if (timer != null) {
        clearTimeout(timer);
        dismissTimers.delete(id);
    }
}

function scheduleDismiss(record: ToastRecord) {
    clearDismissTimer(record.id);
    if (record.durationMs === TOAST_PERSISTENT_DURATION_MS) {
        return;
    }
    const remaining = record.pausedRemainingMs ?? record.durationMs;
    if (remaining <= 0) {
        dismiss(record.id);
        return;
    }
    const timer = setTimeout(() => dismiss(record.id), remaining);
    dismissTimers.set(record.id, timer);
}

function createId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `toast-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function getToastSnapshot(): readonly ToastRecord[] {
    return toastStack;
}

export function subscribeToasts(listener: ToastListener): () => void {
    listeners.add(listener);
    listener([...toastStack]);
    return () => listeners.delete(listener);
}

export function dismissToast(id: string): void {
    dismiss(id);
}

function dismiss(id: string) {
    clearDismissTimer(id);
    const next = toastStack.filter((item) => item.id !== id);
    if (next.length === toastStack.length) {
        return;
    }
    toastStack = next;
    emit();
}

function push(variant: ToastVariant, message: string, options?: ToastOptions): string {
    const trimmed = message.trim();
    if (!trimmed) {
        return '';
    }
    const id = options?.id ?? createId();
    const durationMs = options?.durationMs ?? TOAST_DEFAULT_DURATION_MS;
    const record: ToastRecord = {
        id,
        variant,
        message: trimmed,
        durationMs,
        createdAt: Date.now(),
        pausedRemainingMs: null,
    };
    const capped = [...toastStack.filter((item) => item.id !== id), record].slice(-TOAST_MAX_VISIBLE);
    for (const removed of toastStack) {
        if (!capped.some((item) => item.id === removed.id)) {
            clearDismissTimer(removed.id);
        }
    }
    toastStack = capped;
    emit();
    scheduleDismiss(record);
    return id;
}

export function pauseToast(id: string) {
    const index = toastStack.findIndex((item) => item.id === id);
    if (index < 0) {
        return;
    }
    const record = toastStack[index]!;
    clearDismissTimer(id);
    if (record.pausedRemainingMs != null) {
        return;
    }
    const elapsed = Date.now() - record.createdAt;
    const remaining = Math.max(0, record.durationMs - elapsed);
    const next = { ...record, pausedRemainingMs: remaining };
    toastStack = [...toastStack.slice(0, index), next, ...toastStack.slice(index + 1)];
    emit();
}

export function resumeToast(id: string) {
    const index = toastStack.findIndex((item) => item.id === id);
    if (index < 0) {
        return;
    }
    const record = toastStack[index]!;
    if (record.pausedRemainingMs == null) {
        scheduleDismiss(record);
        return;
    }
    const next: ToastRecord = { ...record, createdAt: Date.now(), durationMs: record.pausedRemainingMs, pausedRemainingMs: null };
    toastStack = [...toastStack.slice(0, index), next, ...toastStack.slice(index + 1)];
    emit();
    scheduleDismiss(next);
}

export function updateToast(
    id: string,
    patch: {
        variant?: ToastVariant;
        message?: string;
        durationMs?: number;
    },
): void {
    const index = toastStack.findIndex((item) => item.id === id);
    if (index < 0) {
        if (patch.variant && patch.message) {
            push(patch.variant, patch.message, { id, durationMs: patch.durationMs });
        }
        return;
    }
    const record = toastStack[index]!;
    const next: ToastRecord = {
        ...record,
        variant: patch.variant ?? record.variant,
        message: patch.message?.trim() ? patch.message.trim() : record.message,
        durationMs: patch.durationMs ?? record.durationMs,
        createdAt: Date.now(),
        pausedRemainingMs: null,
    };
    clearDismissTimer(id);
    toastStack = [...toastStack.slice(0, index), next, ...toastStack.slice(index + 1)];
    emit();
    scheduleDismiss(next);
}

export const toast = {
    success(message: string, options?: ToastOptions) {
        return push('success', message, options);
    },
    error(message: string, options?: ToastOptions) {
        return push('error', message, options);
    },
    warning(message: string, options?: ToastOptions) {
        return push('warning', message, options);
    },
    info(message: string, options?: ToastOptions) {
        return push('info', message, options);
    },
    loading(message: string, options?: ToastOptions) {
        return push('loading', message, { durationMs: TOAST_PERSISTENT_DURATION_MS, ...options });
    },
    dismiss: dismissToast,
    update: updateToast,
};

export function useToast() {
    return toast;
}

/** Imperative helper for `{ ok, error? }` mutation results. */
export function toastMutationResult(result: { ok: boolean; error?: string }, successMessage: string, failureFallback = 'Something went wrong. Please try again.'): boolean {
    if (result.ok) {
        toast.success(successMessage);
        return true;
    }
    toast.error(result.error?.trim() || failureFallback);
    return false;
}