'use client';

import { EQUIPMENT_TYPES } from '@/lib/onboarding/truck-share';
import { useState } from 'react';

type TruckShareNudgeProps = {
    tenantId: string;
    onCompleted?: () => void;
};

const TruckShareNudge = ({ tenantId, onCompleted }: TruckShareNudgeProps) => {
    const [equipment, setEquipment] = useState<string>('Dry Van');
    const [share, setShare] = useState('65');
    const [pending, setPending] = useState(false);
    const [dismissed, setDismissed] = useState(false);

    if (dismissed) {
        return null;
    }

    const save = async (complete: boolean) => {
        setPending(true);
        const response = await fetch('/api/onboarding/truck-setup', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                tenantId,
                equipmentType: equipment,
                revenueSharePercent: Number(share),
                complete,
            }),
        });
        setPending(false);
        if (response.ok && complete) {
            onCompleted?.();
        }
    };

    const dismiss = async () => {
        setPending(true);
        await fetch('/api/onboarding/truck-setup', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ tenantId, dismissNudge: true }),
        });
        setPending(false);
        setDismissed(true);
    };

    return (
        <div className="panel mb-6 border border-primary/20 bg-primary/5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <p className="font-bold text-black dark:text-white-light">Add your truck & revenue share</p>
                    <p className="mt-1 text-sm text-white-dark">Finish this anytime during your trial. It does not block your dashboard.</p>
                </div>
                <button type="button" className="text-sm font-semibold text-white-dark underline" onClick={() => void dismiss()} disabled={pending}>
                    Dismiss
                </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
                {EQUIPMENT_TYPES.map((type) => (
                    <button
                        key={type}
                        type="button"
                        className={`rounded-full border px-3 py-1 text-xs font-bold ${equipment === type ? 'border-primary bg-primary text-white' : 'border-[#e0e6ed] text-white-dark'}`}
                        onClick={() => setEquipment(type)}
                    >
                        {type}
                    </button>
                ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <div>
                    <label htmlFor="revenue-share">Revenue share %</label>
                    <input id="revenue-share" className="form-input" value={share} onChange={(event) => setShare(event.target.value)} inputMode="decimal" />
                </div>
                <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void save(true)}>
                    Save setup
                </button>
            </div>
        </div>
    );
};

export default TruckShareNudge;