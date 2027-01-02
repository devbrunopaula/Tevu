import IconInfoCircle from '@/components/icon/icon-info-circle';

export function FleetPeriodNote({ text }: { text: string | null | undefined }) {
    if (!text) {
        return null;
    }
    return (
        <p className="mt-1 flex items-start gap-1 text-[11px] font-semibold leading-snug text-[#888ea8]">
            <IconInfoCircle className="mt-px h-3 w-3 shrink-0 opacity-90" aria-hidden />
            <span>{text}</span>
        </p>
    );
}