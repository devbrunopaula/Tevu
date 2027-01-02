'use client';

import { useEffect } from 'react';

function report(payload: { message: string; name?: string; stack?: string; route?: string }) {
    void fetch('/api/errors', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, source: 'client', route: payload.route ?? window.location.pathname }),
    }).catch(() => undefined);
}

export default function ErrorReporter() {
    useEffect(() => {
        const onError = (event: ErrorEvent) => {
            report({ message: event.message, name: event.error?.name, stack: event.error?.stack });
        };
        const onRejection = (event: PromiseRejectionEvent) => {
            const reason = event.reason;
            report({
                message: reason instanceof Error ? reason.message : String(reason),
                name: reason instanceof Error ? reason.name : 'UnhandledRejection',
                stack: reason instanceof Error ? reason.stack : undefined,
            });
        };
        window.addEventListener('error', onError);
        window.addEventListener('unhandledrejection', onRejection);
        return () => {
            window.removeEventListener('error', onError);
            window.removeEventListener('unhandledrejection', onRejection);
        };
    }, []);
    return null;
}
