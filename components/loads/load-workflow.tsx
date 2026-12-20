'use client';

import {
    DISPATCH_STATUS_LABELS,
    LOAD_STATUSES,
    LOAD_STATUS_LABELS,
    dispatchLabel,
    isDispatchStatus,
    isLoadStatus,
    loadStatusTextClass,
    type DispatchStatus,
    type LoadStatus,
} from '@/lib/loads/dispatch';

/** Colored hover-table status control (no badge pills). */
export function StatusHoverSelect({ value, disabled, label, onChange }: { value: string; disabled?: boolean; label: string; onChange: (status: LoadStatus) => void }) {
    const status = isLoadStatus(value) ? value : 'booked';
    return (
        <select
            className={`form-select form-select-sm w-[7.5rem] cursor-pointer border-0 bg-transparent py-1 text-xs font-semibold shadow-none focus:ring-0 dark:bg-transparent ${loadStatusTextClass(status)}`}
            aria-label={label}
            value={status}
            disabled={disabled}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => {
                event.stopPropagation();
                if (isLoadStatus(event.target.value)) {
                    onChange(event.target.value);
                }
            }}
        >
            {LOAD_STATUSES.map((item) => (
                <option key={item} value={item}>
                    {LOAD_STATUS_LABELS[item]}
                </option>
            ))}
        </select>
    );
}

export function StatusSelect({ value, disabled, label, onChange }: { value: string; disabled?: boolean; label: string; onChange: (status: LoadStatus) => void }) {
    return (
        <select
            className="form-select form-select-sm w-[7.5rem] py-1 text-xs"
            aria-label={label}
            value={isLoadStatus(value) ? value : 'booked'}
            disabled={disabled}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => {
                event.stopPropagation();
                if (isLoadStatus(event.target.value)) {
                    onChange(event.target.value);
                }
            }}
        >
            {LOAD_STATUSES.map((status) => (
                <option key={status} value={status}>
                    {LOAD_STATUS_LABELS[status]}
                </option>
            ))}
        </select>
    );
}

export function DispatchToggle({ value, disabled, label, onChange }: { value: string; disabled?: boolean; label: string; onChange: (status: DispatchStatus) => void }) {
    const confirmed = value === 'confirmed';
    return (
        <button
            type="button"
            className={`badge ${confirmed ? 'bg-success' : 'bg-warning'}`}
            aria-label={label}
            disabled={disabled}
            onClick={(event) => {
                event.stopPropagation();
                onChange(confirmed ? 'not_sent' : 'confirmed');
            }}
        >
            {isDispatchStatus(value) ? DISPATCH_STATUS_LABELS[value] : dispatchLabel(value)}
        </button>
    );
}
