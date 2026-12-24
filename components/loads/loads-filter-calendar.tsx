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

    const today = new Date();
    const dayClass = (day: number) => {
        const iso = isoDate(year, monthIndex, day);
        const isStart = rangeFrom === iso;
        const isEnd = rangeTo === iso;
        const inRange = Boolean(rangeFrom && rangeTo && iso >= rangeFrom && iso <= rangeTo);
        const isToday = today.getFullYear() === year && today.getMonth() === monthIndex && today.getDate() === day;
        const base = 'flex h-[30px] w-full items-center justify-center text-[13px] font-semibold';
        if (isStart || isEnd) {
            return `${base} rounded-full bg-[#4361ee] font-bold text-white`;
        }
        if (inRange) {
            return `${base} bg-[#eaf1ff] text-[#4361ee]`;
        }
        if (isToday) {
            return `${base} rounded-full ring-2 ring-[#4361ee] ring-inset text-[#3b3f5c] dark:text-white-light`;
        }
        return `${base} text-[#3b3f5c] hover:bg-[#f6f8fa] dark:text-white-dark dark:hover:bg-white/5`;
    };

    return (
        <div className="rounded-[8px] border border-[#e0e6ed] bg-white p-3 shadow-[0px_8px_10px_rgba(14,23,38,0.14)] dark:border-[#17263c] dark:bg-[#0e1726]">
            <div className="mb-2 flex items-center justify-between">
                <button type="button" className="grid h-7 w-7 place-content-center text-[#3b3f5c] dark:text-white-dark" aria-label="Previous month" onClick={() => onMonthChange(new Date(year, monthIndex - 1, 1))}>
                    ‹
                </button>
                <span className="text-[15px] font-bold text-[#0e1726] dark:text-white-light">{monthLabel}</span>
                <button type="button" className="grid h-7 w-7 place-content-center text-[#3b3f5c] dark:text-white-dark" aria-label="Next month" onClick={() => onMonthChange(new Date(year, monthIndex + 1, 1))}>
                    ›
                </button>
            </div>
            <div className="grid grid-cols-7 text-center text-xs font-bold text-[#888ea8]">
                {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((label) => (
                    <span key={label} className="py-1">
                        {label}
                    </span>
                ))}
            </div>
            <div className="mt-1 grid grid-cols-7">
                {weeks.flat().map((day, index) =>
                    day == null ? (
                        <span key={`empty-${index}`} className="h-[30px]" aria-hidden />
                    ) : (
                        <button key={`${year}-${monthIndex}-${day}`} type="button" className={dayClass(day)} onClick={() => onSelectDay(isoDate(year, monthIndex, day))}>
                            {day}
                        </button>
                    ),
                )}
            </div>
            <div className="mt-3 border-t border-[#ebedf2] pt-2 text-xs font-semibold text-[#3b3f5c] dark:border-[#17263c] dark:text-white-dark">
                {rangeFrom ? formatFilterDisplayDate(rangeFrom) : 'Start'}
                {'  →  '}
                {rangeTo ? formatFilterDisplayDate(rangeTo) : 'End'}
            </div>
        </div>
    );
}