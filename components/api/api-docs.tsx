'use client';

import { ApiReferenceReact } from '@scalar/api-reference-react';
import '@scalar/api-reference-react/style.css';
import { openApiDocument } from '@/lib/api/v1/openapi';

export default function ApiDocs() {
    return (
        <div className="min-h-screen bg-white">
            <ApiReferenceReact
                configuration={{
                    content: openApiDocument,
                    theme: 'default',
                    hideModels: false,
                    authentication: {
                        preferredSecurityScheme: 'bearerAuth',
                    },
                }}
            />
        </div>
    );
}
