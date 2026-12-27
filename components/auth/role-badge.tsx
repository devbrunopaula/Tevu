const RoleBadge = ({ label }: { label: string }) => {
    return <span className="inline-flex rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary">{label}</span>;
};

export default RoleBadge;
