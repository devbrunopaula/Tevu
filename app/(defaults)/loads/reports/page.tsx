import { LoadsSectionHeader } from '@/components/loads/loads-section-header';
import React from 'react';

export const dynamic = 'force-dynamic';

export default function LoadsReportsPage() {
    return (
        <>
            <LoadsSectionHeader title="Reports" />
            <div className="panel">
                <p className="text-sm text-white-dark">Load reports will appear here. Nothing is listed yet.</p>
            </div>
        </>
    );
}
