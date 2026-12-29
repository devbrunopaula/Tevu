export function MotiveSyncBadge({ source }: { source?: string | null }) {
    if (source !== 'motive') {
        return null;
    }
    return (
        <span className="inline-flex items-center rounded-full bg-[#eef4ff] px-2 py-0.5 text-[11px] font-semibold text-primary dark:bg-[#1b2e4b]" data-motive-sync-badge>
            Synced from Motive
        </span>
    );
}

export function MotiveSyncNote({ locked }: { locked: boolean }) {
    if (!locked) {
        return null;
    }
    return (
        <p className="mt-2 flex items-start gap-2 text-[11px] text-[#888ea8]" data-motive-sync-note>
            <span className="mt-[1px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#e6eaf2] text-[10px] font-bold text-[#888ea8]">!</span>
            <span>Synced automatically from Motive.</span>
        </p>
    );
}
