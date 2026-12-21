'use client';

import IconCalendar from '@/components/icon/icon-calendar';
import { formatStopDate } from '@/lib/loads/create-form';

export function CreateLoadDateField({
    id,
    value,
    onChange,
}: {
    id: string;
    value: string;
    onChange: (value: string) => void;
}) {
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
                className="form-input cursor-pointer pe-10"
                value={value ? formatStopDate(value) : ''}
                placeholder="Select date"
                onClick={(event) => openPicker(event.currentTarget.parentElement as HTMLElement)}
            />
            <IconCalendar className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white-dark" />
            <input type="date" aria-hidden tabIndex={-1} className="pointer-events-none absolute inset-0 opacity-0" value={value} onChange={(event) => onChange(event.target.value)} />
        </div>
    );
}
