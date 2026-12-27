import type { ReactNode } from 'react';

export default function OfficeLayout({ children }: { children: ReactNode }) {
    return <div className="min-h-[100dvh] bg-[#060818]">{children}</div>;
}