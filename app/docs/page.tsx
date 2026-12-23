import ApiDocs from '@/components/api/api-docs';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Tevu Public API',
    description: 'Developer documentation for the Tevu REST API — loads, fuel, ELD, IFTA, settlements, and webhooks.',
};

export default function DocsPage() {
    return <ApiDocs />;
}
