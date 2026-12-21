import React from 'react';

export const dynamic = 'force-dynamic';

export default function LoadsHistoryPage() {
    return (
        <div className="panel">
            <h2 className="text-lg font-semibold text-black dark:text-white-light">History</h2>
            <p className="mt-2 text-sm text-white-dark">Load activity history will appear here. Nothing is listed yet.</p>
        </div>
    );
}