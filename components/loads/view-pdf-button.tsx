'use client';

import { createLoadDocumentUrl } from '@/app/(defaults)/loads/actions';
import { MouseEvent, useState } from 'react';

const ViewPdfButton = ({ documentId, compact = false }: { documentId: string; compact?: boolean }) => {
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const openPdf = async (event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        setPending(true);
        setError(null);
        try {
            const result = await createLoadDocumentUrl(documentId);
            setPending(false);
            if (!result.ok) {
                setError(result.error);
                return;
            }
            window.open(result.url, '_blank', 'noopener,noreferrer');
        } catch {
            setPending(false);
            setError('Could not open that PDF.');
        }
    };

    return (
        <div className={compact ? 'flex justify-center' : undefined} onClick={(event) => event.stopPropagation()}>
            <button
                type="button"
                className={compact ? 'btn btn-sm btn-outline-primary inline-flex w-auto px-2.5' : 'btn btn-outline-primary min-h-14 w-full text-base md:w-auto'}
                onClick={(event) => void openPdf(event)}
                disabled={pending}
                title={compact ? 'Opens a link that expires in 2 minutes' : undefined}
            >
                {pending ? 'Opening…' : 'View PDF'}
            </button>
            {compact ? null : <p className="mt-1 text-xs text-white-dark">Link expires in 2 minutes.</p>}
            {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
        </div>
    );
};

export default ViewPdfButton;
