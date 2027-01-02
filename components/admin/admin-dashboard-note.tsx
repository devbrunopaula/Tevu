export default function AdminDashboardNote({ children }: { children: string }) {
    return (
        <p className="flex items-start gap-1.5 font-nunito text-[11px] font-normal text-[#888ea8] dark:text-[#a0a8c0]">
            <span
                className="mt-0.5 grid h-3.5 w-3.5 shrink-0 place-content-center rounded-full border border-[#888ea8] text-[9px] font-bold leading-none text-[#888ea8] dark:border-[#a0a8c0] dark:text-[#a0a8c0]"
                aria-hidden="true"
            >
                !
            </span>
            <span>{children}</span>
        </p>
    );
}
