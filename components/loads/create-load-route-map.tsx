import { pickupStop, stopCityState, type CreateLoadFormValue } from '@/lib/loads/create-form';

export function CreateLoadRouteMap({ form }: { form: CreateLoadFormValue }) {
    const pickup = pickupStop(form);
    const origin = pickup ? stopCityState(pickup) : 'Pickup not set';
    const trailerStop = form.stops.find((stop) => stop.loadType === 'drop_hook' && stop.trailerNumber.trim());
    const trailerCode = trailerStop?.trailerNumber.trim() || null;
    const mid = form.stops.find((stop) => stop.id !== pickup?.id);
    const midLabel = mid ? `Stop 1 · ${stopCityState(mid)}` : null;

    return (
        <div className="relative overflow-hidden rounded-md border border-[#e0e6ed] bg-[#eef3fb] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
            <svg viewBox="0 0 360 170" className="block h-[170px] w-full" aria-hidden>
                <rect width="360" height="170" fill="#d9e4f5" />
                <path d="M0 52h360" stroke="#c5d3ea" strokeWidth="18" />
                <path d="M84 0v170" stroke="#c5d3ea" strokeWidth="14" />
                <path d="M0 102h360" stroke="#c5d3ea" strokeWidth="12" />
                <path d="M28 128 C 90 110, 150 64, 210 48 C 250 38, 300 28, 336 22" fill="none" stroke="#4361ee" strokeWidth="4" strokeLinecap="round" />
                <circle cx="50" cy="118" r="7" fill="#00ab55" stroke="white" strokeWidth="2" />
                <circle cx="180" cy="58" r="7" fill="#e2a03f" stroke="white" strokeWidth="2" />
                <circle cx="310" cy="24" r="7" fill="#e7515a" stroke="white" strokeWidth="2" />
            </svg>
            <div className="pointer-events-none absolute inset-0">
                <span className="absolute bottom-3 left-2 rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#0e1726] shadow-sm">{origin}</span>
                {midLabel ? (
                    <span className="absolute left-[32%] top-[42%] rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#0e1726] shadow-sm">{midLabel}</span>
                ) : null}
                {trailerCode ? (
                    <span className="absolute right-[28%] top-[22%] rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-primary shadow-sm">{trailerCode}</span>
                ) : null}
                <span className="absolute right-3 top-[22%] rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#e7515a] shadow-sm">Delivery</span>
            </div>
        </div>
    );
}
