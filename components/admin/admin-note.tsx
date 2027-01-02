export default function AdminNote({ children }: { children: string }) {
    return (
        <p className="flex items-start gap-1.5 text-xs text-white-dark">
            <span className="mt-0.5 grid h-3.5 w-3.5 shrink-0 place-content-center rounded-full border border-white-dark text-[9px] font-bold leading-none" aria-hidden="true">
                !
            </span>
            <span>{children}</span>
        </p>
    );
}
