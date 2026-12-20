'use client';

const WIDTH = 99;
const HEIGHT = 34;
const PAD = 2;

function normalizeSeries(values: readonly number[], min: number, max: number): number[] {
    const span = max - min || 1;
    return values.map((value) => PAD + ((max - value) / span) * (HEIGHT - PAD * 2));
}

function linePath(points: Array<{ x: number; y: number }>): string {
    if (points.length === 0) {
        return '';
    }
    return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ');
}

type FuelPriceSparklineProps = {
    national: readonly number[];
    company: ReadonlyArray<number | null>;
    className?: string;
};

export default function FuelPriceSparkline({ national, company, className }: FuelPriceSparklineProps) {
    const merged = [...national, ...company.filter((value): value is number => value != null && Number.isFinite(value))];
    if (merged.length === 0) {
        return <div className={className} style={{ width: WIDTH, height: HEIGHT }} />;
    }
    const min = Math.min(...merged);
    const max = Math.max(...merged);
    const count = Math.max(national.length, company.length, 2);
    const step = (WIDTH - PAD * 2) / Math.max(count - 1, 1);

    const nationalY = normalizeSeries(national, min, max);
    const nationalPoints = nationalY.map((y, index) => ({ x: PAD + index * step, y }));

    const companyPoints = company
        .map((value, index) => {
            if (value == null || !Number.isFinite(value)) {
                return null;
            }
            const y = PAD + ((max - value) / (max - min || 1)) * (HEIGHT - PAD * 2);
            return { x: PAD + index * step, y };
        })
        .filter((point): point is { x: number; y: number } => point != null);

    return (
        <svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={className} aria-hidden>
            <path d={linePath(nationalPoints)} fill="none" stroke="#888ea8" strokeWidth={1.5} strokeDasharray="4 3" strokeLinecap="round" />
            {companyPoints.length >= 2 ? (
                <path d={linePath(companyPoints)} fill="none" stroke="#4361ee" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            ) : null}
        </svg>
    );
}