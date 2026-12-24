export function CreateLoadSegmented<T extends string>({
    label,
    value,
    options,
    onChange,
    hint,
}: {
    label: string;
    value: T;
    options: Array<{ id: T; label: string }>;
    onChange: (value: T) => void;
    hint?: string;
}) {
    return (
        <div>
            <p className="mb-1.5 text-[13px] font-semibold text-[#0e1726] dark:text-white-light">{label}</p>
            <div className="flex flex-wrap gap-2">
                {options.map((option) => {
                    const selected = option.id === value;
                    return (
                        <button
                            key={option.id}
                            type="button"
                            onClick={() => onChange(option.id)}
                            className={`inline-flex h-[34px] min-w-[100px] items-center justify-center rounded-md px-3 text-[13px] font-semibold ${
                                selected ? 'bg-primary text-white' : 'border border-[#e0e6ed] bg-white text-[#0e1726] dark:border-[#1b2e4b] dark:bg-transparent dark:text-white-light'
                            }`}
                        >
                            {option.label}
                        </button>
                    );
                })}
            </div>
            {hint ? <p className="mt-1.5 text-xs text-white-dark">{hint}</p> : null}
        </div>
    );
}
