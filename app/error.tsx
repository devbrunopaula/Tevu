'use client';

import { shortErrorId } from '@/lib/errors/redact';
import { useEffect } from 'react';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    const requestId = error.digest || 'unknown';
    useEffect(() => {
        void fetch('/api/errors', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: error.message, name: error.name, stack: error.stack, source: 'client' }),
        }).catch(() => undefined);
    }, [error]);

    return (
        <div className="panel mx-auto mt-10 max-w-md text-center">
            <h1 className="text-xl font-bold">Something went wrong</h1>
            <p className="mt-2 text-sm text-white-dark">Error ID: {shortErrorId(requestId)}</p>
            <button type="button" className="btn btn-primary mt-4" onClick={() => reset()}>
                Try again
            </button>
        </div>
    );
}
