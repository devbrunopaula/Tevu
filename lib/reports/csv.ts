import { sheetRows } from '@/lib/reports/aggregate';
import type { ReportSheet, ReportSnapshot } from '@/lib/reports/types';

function csvEscape(value: string): string {
    if (/[",\n]/.test(value)) {
        return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
}

export function snapshotToCsv(snapshot: ReportSnapshot, sheet: ReportSheet = snapshot.filters.sheet): string {
    const table = sheetRows(snapshot, sheet);
    const lines = [table.headers.map(csvEscape).join(',')];
    for (const row of table.rows) {
        lines.push(row.map(csvEscape).join(','));
    }
    return `${lines.join('\n')}\n`;
}

export function csvFilename(snapshot: ReportSnapshot, sheet: ReportSheet = snapshot.filters.sheet): string {
    return `tevu-reports-${sheet}-${snapshot.range.startIso}-to-${snapshot.range.endIso}.csv`;
}
