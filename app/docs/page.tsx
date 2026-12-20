import ApiDocs from '@/components/api/api-docs';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'API Docs',
};

export default function DocsPage() {
    return <ApiDocs />;
}
