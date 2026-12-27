import { getNationalDieselBenchmark } from '@/lib/fuel/national-diesel';
import { NextResponse } from 'next/server';

export const revalidate = 86400;

export async function GET() {
    const benchmark = await getNationalDieselBenchmark();
    return NextResponse.json({
        source: benchmark.source,
        weeks: benchmark.weeks,
    });
}