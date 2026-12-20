export const WEEK_START_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
export type WeekStartDay = (typeof WEEK_START_DAYS)[number];

export type WeekDefinition = {
    weekStartDay: WeekStartDay;
    weekCutoffTime: string;
};

export const DEFAULT_WEEK_DEFINITION: WeekDefinition = {
    weekStartDay: 'monday',
    weekCutoffTime: '23:59',
};

const DAY_LABEL: Record<WeekStartDay, string> = {
    sunday: 'Sunday',
    monday: 'Monday',
    tuesday: 'Tuesday',
    wednesday: 'Wednesday',
    thursday: 'Thursday',
    friday: 'Friday',
    saturday: 'Saturday',
};

const JS_DAY_BY_WEEK_START: Record<WeekStartDay, number> = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
};

const TIME_RE = /^([01][0-9]|2[0-3]):([0-5][0-9])$/;

export function isWeekStartDay(value: string): value is WeekStartDay {
    return (WEEK_START_DAYS as readonly string[]).includes(value);
}

export function parseCutoffTime(value: string): { hours: number; minutes: number } | null {
    const match = TIME_RE.exec(value.trim());
    if (!match) {
        return null;
    }
    return { hours: Number(match[1]), minutes: Number(match[2]) };
}

export function validateWeekCutoffTime(value: string): string | null {
    if (!parseCutoffTime(value)) {
        return 'Enter a valid time (HH:MM).';
    }
    return null;
}

export function validateWeekStartDay(value: string): string | null {
    if (!isWeekStartDay(value)) {
        return 'Choose a week start day.';
    }
    return null;
}

/** Normalize `<input type="time">` values (often `HH:MM:SS`) to `HH:MM`. */
export function normalizeWeekCutoffTimeInput(value: string): string {
    const trimmed = value.trim();
    const match = /^(\d{2}):(\d{2})/.exec(trimmed);
    if (!match) {
        return DEFAULT_WEEK_DEFINITION.weekCutoffTime;
    }
    const candidate = `${match[1]}:${match[2]}`;
    return parseCutoffTime(candidate) ? candidate : DEFAULT_WEEK_DEFINITION.weekCutoffTime;
}

export function weekDefinitionFromRow(row: Record<string, unknown> | null | undefined): WeekDefinition {
    const dayRaw = typeof row?.week_start_day === 'string' ? row.week_start_day.trim().toLowerCase() : '';
    const timeRaw = typeof row?.week_cutoff_time === 'string' ? normalizeWeekCutoffTimeInput(row.week_cutoff_time) : DEFAULT_WEEK_DEFINITION.weekCutoffTime;
    return {
        weekStartDay: isWeekStartDay(dayRaw) ? dayRaw : DEFAULT_WEEK_DEFINITION.weekStartDay,
        weekCutoffTime: parseCutoffTime(timeRaw) ? timeRaw : DEFAULT_WEEK_DEFINITION.weekCutoffTime,
    };
}

export function validateWeekDefinitionForm(input: { weekStartDay: string; weekCutoffTime: string }): Record<string, string> {
    const errors: Record<string, string> = {};
    const dayError = validateWeekStartDay(input.weekStartDay);
    if (dayError) {
        errors.weekStartDay = dayError;
    }
    const timeError = validateWeekCutoffTime(normalizeWeekCutoffTimeInput(input.weekCutoffTime));
    if (timeError) {
        errors.weekCutoffTime = timeError;
    }
    return errors;
}

export function weekEndDayLabel(weekStartDay: WeekStartDay): string {
    const startIdx = WEEK_START_DAYS.indexOf(weekStartDay);
    const endIdx = (startIdx + 6) % WEEK_START_DAYS.length;
    return DAY_LABEL[WEEK_START_DAYS[endIdx]];
}

function formatCutoffPlain(time: string): string {
    const parsed = parseCutoffTime(time);
    if (!parsed) {
        return time;
    }
    const { hours, minutes } = parsed;
    const period = hours >= 12 ? 'p.m.' : 'a.m.';
    const hour12 = hours % 12 === 0 ? 12 : hours % 12;
    const minutePart = minutes === 0 ? '' : `:${String(minutes).padStart(2, '0')}`;
    return `${hour12}${minutePart} ${period}`;
}

export function describeWeekPeriod(def: WeekDefinition): string {
    const startLabel = DAY_LABEL[def.weekStartDay];
    const endLabel = weekEndDayLabel(def.weekStartDay);
    const cutoffLabel = formatCutoffPlain(def.weekCutoffTime);
    return `Your work week runs from ${startLabel} at 12:00 a.m. through ${endLabel} at ${cutoffLabel}.`;
}

export function jsDayForWeekStart(day: WeekStartDay): number {
    return JS_DAY_BY_WEEK_START[day];
}