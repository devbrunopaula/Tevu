'use client';

import OnlineStatusDot from '@/components/presence/online-dot';
import { initialsFromName } from '@/lib/account/settings';

export default function AccountAvatar({
    name,
    src,
    className,
    userId = null,
    dotSide = 'end',
    dotSize = 'sm',
}: {
    name: string;
    src: string | null | undefined;
    className: string;
    userId?: string | null;
    dotSide?: 'end' | 'start';
    dotSize?: 'sm' | 'md';
}) {
    const face = src ? (
        <img key={src} src={src} alt="" className={`${className} object-cover`} />
    ) : (
        <span aria-hidden="true" className={`grid place-content-center bg-white-light font-semibold text-primary dark:bg-dark/40 ${className}`}>
            {initialsFromName(name)}
        </span>
    );
    if (!userId) {
        return face;
    }
    return (
        <span className="relative inline-flex shrink-0">
            {face}
            <OnlineStatusDot userId={userId} side={dotSide} size={dotSize} />
        </span>
    );
}
