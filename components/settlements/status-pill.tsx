import { SETTLEMENT_STATUS_LABELS, type SettlementStatus } from '@/lib/settlements/types';

export function SettlementStatusPill({ status }: { status: SettlementStatus }) {
    const tone =
        status === 'paid' ? 'bg-success/10 text-success' : status === 'approved' ? 'bg-primary/10 text-primary' : 'bg-warning/10 text-warning';
    return <span className={`badge ${tone}`}>{SETTLEMENT_STATUS_LABELS[status]}</span>;
}
