'use client';

/** Vristo input-group with % addon on the right. */
export function RevenueShareInput({ id, value, onChange, disabled }: { id: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
    return (
        <div className="flex">
            <input
                id={id}
                className="form-input flex-1 ltr:rounded-r-none rtl:rounded-l-none"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                inputMode="decimal"
                disabled={disabled}
            />
            <div className="flex items-center justify-center border border-[#e0e6ed] bg-[#eee] px-3 font-semibold ltr:rounded-r-md ltr:border-l-0 rtl:rounded-l-md rtl:border-r-0 dark:border-[#17263c] dark:bg-[#1b2e4b]">
                %
            </div>
        </div>
    );
}