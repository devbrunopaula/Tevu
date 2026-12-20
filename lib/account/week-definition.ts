export const WEEK_START_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
export type WeekStartDay = (typeof WEEK_START_DAYS)[number];

export type WeekDefinition = {
    weekStartDay: WeekStartDay;
};

export const DEFAULT_WEEK_DEFINITION: WeekDefinition = {
    weekStartDay: 'monday',
};

/** Fixed system-wide cutoff: 11:59 AM on the day before the next week starts. */
export const WEEK_CUTOFF_HOUR = 11;
export const WEEK_CUTOFF_MINUTE = 59;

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

export function isWeekStartDay(value: string): value is WeekStartDay {
    return (WEEK_START_DAYS as readonly string[]).includes(value);
}

export function validateWeekStartDay(value: string): string | null {
    if (!isWeekStartDay(value)) {
        return 'Choose a week start day.';
    }
    return null;
}

export function weekDefinitionFromRow(row: Record<string, unknown> | null | undefined): WeekDefinition {
    const dayRaw = typeof row?.week_start_day === 'string' ? row.week_start_day.trim().toLowerCase() : '';
    return {
        weekStartDay: isWeekStartDay(dayRaw) ? dayRaw : DEFAULT_WEEK_DEFINITION.weekStartDay,
    };
}

export function validateWeekDefinitionForm(input: { weekStartDay: string }): Record<string, string> {
    const errors: Record<string, string> = {};
    const dayError = validateWeekStartDay(input.weekStartDay);
    if (dayError) {
        errors.weekStartDay = dayError;
    }
    return errors;
}

export function weekEndDayLabel(weekStartDay: WeekStartDay): string {
    const startIdx = WEEK_START_DAYS.indexOf(weekStartDay);
    const endIdx = (startIdx + 6) % WEEK_START_DAYS.length;
    return DAY_LABEL[WEEK_START_DAYS[endIdx]];
}

export function describeWeekPeriod(def: WeekDefinition): string {
    const startLabel = DAY_LABEL[def.weekStartDay];
    const endLabel = weekEndDayLabel(def.weekStartDay);
    return `Week runs ${startLabel} 12 AM through ${endLabel} 11:59 AM`;
}

export function jsDayForWeekStart(day: WeekStartDay): number {
    return JS_DAY_BY_WEEK_START[day];
}