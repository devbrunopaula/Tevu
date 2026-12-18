'use client';

import { DISPATCH_STATUS_LABELS, LOAD_STATUSES, LOAD_STATUS_LABELS, dispatchLabel, isDispatchStatus, isLoadStatus, type DispatchStatus, type LoadStatus } from '@/lib/loads/dispatch';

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
