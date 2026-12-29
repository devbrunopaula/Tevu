import type { HosPlan } from '@/lib/freight-intel/types';

export const HOS_MILES_PER_SHIFT = 650;
export const HOS_DRIVE_HOURS_PER_SHIFT = 11;
export const HOS_RESET_HOURS = 10;

export type { HosPlan };

function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

function roundUpToHalfDay(value: number): number {
    return Math.ceil(value * 2) / 2;
}

export function calculateHos(totalMiles: number, tripDays?: number, remainingDriveHours?: number | null): HosPlan {
    const miles = Math.max(0, totalMiles);
    if (miles <= 0) {
        return {
            milesPerShift: HOS_MILES_PER_SHIFT,
            shifts: 0,
            driveHours: 0,
            resets10h: 0,
            minDaysSolo: 0,
            feasibleSolo: true,
        };
    }
    const rawShifts = miles / HOS_MILES_PER_SHIFT;
    const shifts = round1(rawShifts);
    const driveHours = round1(rawShifts * HOS_DRIVE_HOURS_PER_SHIFT);
    const resets10h = Math.max(0, Math.ceil(rawShifts) - 1);
    const minDaysSolo = Math.max(0.5, roundUpToHalfDay((driveHours + resets10h * HOS_RESET_HOURS) / 24));
    const enteredDays = tripDays != null && tripDays > 0 ? tripDays : minDaysSolo;
    const remaining = remainingDriveHours != null && Number.isFinite(remainingDriveHours) ? remainingDriveHours : null;
    const firstShiftHours = Math.min(HOS_DRIVE_HOURS_PER_SHIFT, driveHours);
    const fitsRemaining = remaining == null || remaining + 1e-9 >= firstShiftHours || enteredDays > 1;
    return {
        milesPerShift: HOS_MILES_PER_SHIFT,
        shifts,
        driveHours,
        resets10h,
        minDaysSolo,
        feasibleSolo: enteredDays + 1e-9 >= minDaysSolo && fitsRemaining,
    };
}

export function autoTripDays(totalMiles: number, options: { manual: boolean; scanned: boolean }): number | null {
    if (options.manual || options.scanned) return null;
    const hos = calculateHos(totalMiles);
    return hos.minDaysSolo > 0 ? hos.minDaysSolo : null;
}

export function formatHosSummary(hos: HosPlan): string {
    const resetLabel = hos.resets10h === 1 ? '1× 10h reset' : `${hos.resets10h}× 10h resets`;
    return `${hos.shifts.toFixed(1)} shifts · ${hos.driveHours.toFixed(1)}h drive · ${resetLabel}`;
}
