import { CityStateNowrap } from '@/components/loads/load-route-text';
import { formatAppointment } from '@/lib/loads/dispatch';

export function LoadsPlaceLine({
    city,
    state,
    date,
    timestamp,
}: {
    city: string | null;
    state: string | null;
    date: string | null;
    timestamp: string | null;
}) {
    return (
        <div className="min-w-0">
            <CityStateNowrap city={city} state={state} className="font-semibold text-black dark:text-white-light" />
            <div className="whitespace-nowrap text-xs text-white-dark">{formatAppointment(date, timestamp)}</div>
        </div>
    );
}