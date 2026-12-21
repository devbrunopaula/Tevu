'use client';

function isoDate(year: number, monthIndex: number, day: number): string {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseIso(value: string | null): { year: number; month: number; day: number } | null {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }
    const [y, m, d] = value.split('-').map(Number);
    return { year: y, month: m - 1, day: d };
}

export function formatFilterDisplayDate(value: string | null): string {
    const parsed = parseIso(value);
    if (!parsed) {
        return '';
    }
    return new Date(parsed.year, parsed.month, parsed.day).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
}

export function LoadsFilterCalendar({
    month,
    onMonthChange,
    rangeFrom,
    rangeTo,
    onSelectDay,
}: {
    month: Date;
    onMonthChange: (next: Date) => void;
    rangeFrom: string | null;
    rangeTo: string | null;
    onSelectDay: (iso: string) => void;
}) {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const firstDow = new Date(year, monthIndex, 1).getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const weeks: Array<Array<number | null>> = [];
    let week: Array<number | null> = Array(firstDow).fill(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
        week.push(day);
        if (week.length === 7) {
            weeks.push(week);
            week = [];
        }
    }
    if (week.length > 0) {
        while (week.length < 7) {
            week.push(null);
        }
        weeks.push(week);
    }

    const monthLabel = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const dayClass = (day: number) => {
        const iso = isoDate(year, monthIndex, day);
        const isStart = rangeFrom === iso;
        const isEnd = rangeTo === iso;
        const inRange = rangeFrom && rangeTo && iso >= rangeFrom && iso <= rangeTo;
        const base =
            'flex h-9 min-h-[36px] w-9 items-center justify-center rounded-full text-sm font-semibold transition-colors hover:bg-primary/10 dark:hover:bg-primary/20';
        if (isStart || isEnd) {
            return `${base} bg-primary text-white`;
        }
        if (inRange) {
            return `${base} bg-primary/15 text-primary`;
        }
        return `${base} text-black dark:text-white-dark`;
    };

    return (
        <div className="rounded-md border border-white-light p-3 dark:border-[#17263c]">
            <div className="mb-3 flex items-center justify-between">
                <button
                    type="button"
                    className="btn btn-sm btn-outline-primary min-h-[36px] px-2"
                    aria-label="Previous month"
                    onClick={() => onMonthChange(new Date(year, monthIndex - 1, 1))}
                >
                    ‹
                </button>
                <span className="text-sm font-bold text-black dark:text-white-light">{monthLabel}</span>
                <button
                    type="button"
                    className="btn btn-sm btn-outline-primary min-h-[36px] px-2"
                    aria-label="Next month"
                    onClick={() => onMonthChange(new Date(year, monthIndex + 1, 1))}
                >
                    ›
                </button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold uppercase text-white-dark">
                {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((label) => (
                    <span key={label} className="py-1">
                        {label}
                    </span>
                ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
                {weeks.flat().map((day, index) =>
                    day == null ? (
                        <span key={`empty-${index}`} className="h-9 w-9" aria-hidden />
                    ) : (
                        <button key={`${year}-${monthIndex}-${day}`} type="button" className={dayClass(day)} onClick={() => onSelectDay(isoDate(year, monthIndex, day))}>
                            {day}
                        </button>
                    ),
                )}
            </div>
        </div>
    );
}