import React from 'react';

export default function PublicMarketingLayout({ children }: { children: React.ReactNode }) {
    return <div className="min-h-dvh w-full max-w-full overflow-x-clip text-black dark:text-white-dark">{children}</div>;
}