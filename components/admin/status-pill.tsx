import { statusLabel } from '@/lib/admin/format';

export default function StatusPill({ status, label }: { status: string; label?: string }) {
    const tone =
        status === 'active'
            ? 'bg-[#00ab55]/10 text-[#00ab55]'
            : status === 'trialing'
              ? 'bg-[#4361ee]/10 text-[#4361ee]'
              : status === 'past_due'
                ? 'bg-[#e2a03f]/10 text-[#e2a03f]'
                : 'bg-[#e7515a]/10 text-[#e7515a]';
    return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{label ?? statusLabel(status)}</span>;
}
