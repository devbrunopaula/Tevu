import { LoadsSectionHeader } from '@/components/loads/loads-section-header';
import React from 'react';

export const dynamic = 'force-dynamic';

export default function LoadsHistoryPage() {
    return (
        <>
            <LoadsSectionHeader title="History" />
            <div className="panel">
                <p className="text-sm text-white-dark">Load activity history will appear here. Nothing is listed yet.</p>
            </div>
        </>
    );
}
