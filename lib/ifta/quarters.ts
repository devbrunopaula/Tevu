export type IftaQuarter = {
    key: string;
    year: number;
    quarter: 1 | 2 | 3 | 4;
    start: string;
    end: string;
};

function pad(value: number): string {
    return String(value).padStart(2, '0');
}

function lastDay(year: number, monthIndex: number): string {
    const date = new Date(Date.UTC(year, monthIndex + 1, 0));
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function quarterForDate(value: Date | string): IftaQuarter {
    const date = typeof value === 'string' ? new Date(`${value.slice(0, 10)}T00:00:00.000Z`) : value;
    const year = date.getUTCFullYear();
    const quarter = (Math.floor(date.getUTCMonth() / 3) + 1) as 1 | 2 | 3 | 4;
    const startMonth = (quarter - 1) * 3;
    return {
        key: `${year}-Q${quarter}`,
        year,
        quarter,
        start: `${year}-${pad(startMonth + 1)}-01`,
        end: lastDay(year, startMonth + 2),
    };
}

export function previousQuarter(current: IftaQuarter): IftaQuarter {
    if (current.quarter === 1) {
        return quarterForDate(`${current.year - 1}-10-01`);
    }
    return quarterForDate(`${current.year}-${pad((current.quarter - 2) * 3 + 1)}-01`);
}

/** First Motive connect backfills the current quarter and the previous IFTA quarter. */
export function iftaBackfillWindow(now = new Date()): { start: string; end: string; current: IftaQuarter; previous: IftaQuarter } {
    const current = quarterForDate(now);
    const previous = previousQuarter(current);
    return {
        start: previous.start,
        end: now.toISOString().slice(0, 10),
        current,
        previous,
    };
}

export function dateInQuarter(day: string, quarter: IftaQuarter): boolean {
    const value = day.slice(0, 10);
    return value >= quarter.start && value <= quarter.end;
}
