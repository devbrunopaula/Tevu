import { settlementPdfDownloadUrl } from '@/lib/settlements/settlement-pdf-url';

export function SettlementPdfDownloadLink({
    settlementId,
    className = 'text-primary hover:underline',
    label = 'Download PDF',
}: {
    settlementId: string;
    className?: string;
    label?: string;
}) {
    return (
        <a href={settlementPdfDownloadUrl(settlementId)} className={className} download>
            {label}
        </a>
    );
}