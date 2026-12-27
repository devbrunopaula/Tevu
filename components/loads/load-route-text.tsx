import { cityState } from '@/lib/loads/dispatch';

/** City + state must stay on one line (no orphan `NC` / `GA` wrapping). */
export function CityStateNowrap({ city, state, className = '' }: { city: string | null; state: string | null; className?: string }) {
    return (
        <span data-loads-city-state className={`whitespace-nowrap ${className}`.trim()}>
            {cityState(city, state)}
        </span>
    );
}

/** Origin → destination with each endpoint nowrap; outer nowrap keeps the arrow with its segments in route cells. */
export function LoadRouteNowrap({
    originCity,
    originState,
    destinationCity,
    destinationState,
    className = '',
}: {
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    className?: string;
}) {
    return (
        <span data-loads-route-line className={`inline-flex max-w-full items-baseline whitespace-nowrap ${className}`.trim()}>
            <CityStateNowrap city={originCity} state={originState} />
            <span className="shrink-0 px-1 text-white-dark" aria-hidden>
                →
            </span>
            <CityStateNowrap city={destinationCity} state={destinationState} />
        </span>
    );
}