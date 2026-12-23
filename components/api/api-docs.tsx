'use client';

import DocsPortal from '@/components/api/docs/docs-portal';
import ScalarApiReference from '@/components/api/docs/scalar-api-reference';

export default function ApiDocs() {
    return (
        <>
            <DocsPortal />
            <ScalarApiReference />
        </>
    );
}