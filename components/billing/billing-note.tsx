export function BillingNote({ children }: { children: React.ReactNode }) {
    return (
        <p className="flex items-start gap-1.5 text-[11px] leading-snug text-[#888ea8] dark:text-white-dark">
            <span className="mt-px inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#888ea8] text-[9px] leading-none" aria-hidden="true">
                !
            </span>
            <span>{children}</span>
        </p>
    );
}
