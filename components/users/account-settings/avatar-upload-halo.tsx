'use client';

import { ringStrokeDashoffset } from '@/lib/account/avatar-upload-progress';
import { useId } from 'react';

const HALO_RADIUS = 47;
const HALO_CIRCUMFERENCE = 2 * Math.PI * HALO_RADIUS;

type AvatarUploadHaloProps = {
    progress: number;
    fading: boolean;
};

export default function AvatarUploadHalo({ progress, fading }: AvatarUploadHaloProps) {
    const gradientId = useId();
    const glowId = useId();

    return (
        <svg
            className={`pointer-events-none absolute -inset-0.5 h-[calc(100%+4px)] w-[calc(100%+4px)] -rotate-90 transition-opacity duration-300 ${fading ? 'opacity-0' : 'opacity-100'}`}
            viewBox="0 0 100 100"
            aria-hidden
            data-avatar-upload-halo
        >
            <defs>
                <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#4361ee" />
                    <stop offset="50%" stopColor="#60A5FA" />
                    <stop offset="100%" stopColor="#38BDF8" />
                </linearGradient>
                <filter id={glowId} x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="2.5" result="blur" />
                    <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                    </feMerge>
                </filter>
            </defs>
            <circle cx="50" cy="50" r={HALO_RADIUS} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" />
            <circle
                cx="50"
                cy="50"
                r={HALO_RADIUS}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={HALO_CIRCUMFERENCE}
                strokeDashoffset={ringStrokeDashoffset(progress, HALO_CIRCUMFERENCE)}
                filter={`url(#${glowId})`}
                className="drop-shadow-[0_0_10px_rgba(67,97,238,0.65)]"
                data-avatar-upload-halo-ring
            />
        </svg>
    );
}