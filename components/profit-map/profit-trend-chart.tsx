'use client';

import type { ProfitMapTrendPoint } from '@/lib/profit-map/types';

export function ProfitTrendChart({ points, compact = false }: { points: ProfitMapTrendPoint[]; compact?: boolean }) {
    const width = 332;
    const height = compact ? 58 : 76;
    const padX = 8;
    const padY = 8;
    const values = points.map((point) => point.netProfitCents);
    const min = Math.min(0, ...values);
    const max = Math.max(1, ...values);
    const span = Math.max(1, max - min);
    const coords = points.map((point, index) => {
        const x = padX + (index * (width - padX * 2)) / Math.max(1, points.length - 1);
        const y = height - padY - ((point.netProfitCents - min) / span) * (height - padY * 2);
        return { x, y };
    });
    const line = smoothLine(coords);
    const area = `${line} L ${coords[coords.length - 1]?.x.toFixed(1) ?? padX} ${height - padY} L ${coords[0]?.x.toFixed(1) ?? padX} ${height - padY} Z`;
    const last = coords[coords.length - 1];

    return (
        <svg viewBox={`0 0 ${width} ${height}`} className={compact ? 'h-[58px] w-full' : 'h-[76px] w-full'} role="img" aria-label="Six month profit trend">
            <defs>
                <linearGradient id="profit-map-trend-fill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#00AB55" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#00AB55" stopOpacity="0.02" />
                </linearGradient>
            </defs>
            <path d={area} fill="url(#profit-map-trend-fill)" />
            <path d={line} fill="none" stroke="#00AB55" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            {coords.map((point, index) => (
                <circle key={points[index]?.key ?? index} cx={point.x} cy={point.y} r={index === coords.length - 1 ? 3.4 : 2.6} fill="#ffffff" stroke="#00AB55" strokeWidth="1.8" />
            ))}
            {last ? <circle cx={last.x} cy={last.y} r="3.6" fill="#00AB55" /> : null}
        </svg>
    );
}

function smoothLine(coords: Array<{ x: number; y: number }>): string {
    if (coords.length === 0) {
        return '';
    }
    if (coords.length === 1) {
        return `M ${coords[0]!.x.toFixed(1)} ${coords[0]!.y.toFixed(1)}`;
    }
    let path = `M ${coords[0]!.x.toFixed(1)} ${coords[0]!.y.toFixed(1)}`;
    for (let index = 0; index < coords.length - 1; index += 1) {
        const previous = coords[index === 0 ? index : index - 1]!;
        const current = coords[index]!;
        const next = coords[index + 1]!;
        const after = coords[index + 2] ?? next;
        const cp1x = current.x + (next.x - previous.x) / 6;
        const cp1y = current.y + (next.y - previous.y) / 6;
        const cp2x = next.x - (after.x - current.x) / 6;
        const cp2y = next.y - (after.y - current.y) / 6;
        path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
    }
    return path;
}
