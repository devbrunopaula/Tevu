'use client';

import { formatStopDate } from '@/lib/loads/create-form';

export function CreateLoadDateField({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
    const openPicker = (host: HTMLElement) => {
        const native = host.querySelector<HTMLInputElement>('input[type="date"]');
        if (!native) {
            return;
        }
        if (typeof native.showPicker === 'function') {
            native.showPicker();
            return;
        }
        native.focus();
        native.click();
    };

    return (
        <div className="relative">
            <input
                id={id}
                type="text"
                readOnly
                className="form-input cursor-pointer"
                value={value ? formatStopDate(value) : ''}
                placeholder="Select date"
                onClick={(event) => openPicker(event.currentTarget.parentElement as HTMLElement)}
            />
            <input type="date" aria-hidden tabIndex={-1} className="pointer-events-none absolute inset-0 opacity-0" value={value} onChange={(event) => onChange(event.target.value)} />
        </div>
    );
}
