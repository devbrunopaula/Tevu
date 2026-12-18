'use client';

import { createLoadDocumentUrl } from '@/app/(defaults)/loads/actions';
import { useState } from 'react';

const ViewPdfButton = ({ documentId }: { documentId: string }) => {
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const openPdf = async () => {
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
        <div>
            <button type="button" className="btn btn-outline-primary min-h-14 w-full text-base md:w-auto" onClick={() => void openPdf()} disabled={pending}>
                {pending ? 'Opening…' : 'View PDF'}
            </button>
            <p className="mt-1 text-xs text-white-dark">Link expires in 2 minutes.</p>
            {error ? <p className="mt-1 text-xs text-danger">{error}</p> : null}
        </div>
    );
};

export default ViewPdfButton;
