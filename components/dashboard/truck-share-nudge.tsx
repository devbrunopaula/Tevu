'use client';

import { EQUIPMENT_CHIP_TYPES, equipmentTypeForSave } from '@/lib/onboarding/truck-share';
import { useState } from 'react';

type TruckShareNudgeProps = {
    tenantId: string;
    onCompleted?: () => void;
};

const TruckShareNudge = ({ tenantId, onCompleted }: TruckShareNudgeProps) => {
    const [equipment, setEquipment] = useState<string>('Dry Van');
    const [customEquipment, setCustomEquipment] = useState('');
    const [share, setShare] = useState('65');
    const [pending, setPending] = useState(false);
    const [dismissed, setDismissed] = useState(false);

    if (dismissed) {
        return null;
    }

    const save = async (complete: boolean) => {
        setPending(true);
        const equipmentType = equipmentTypeForSave(equipment, customEquipment);
        const response = await fetch('/api/onboarding/truck-setup', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                tenantId,
                equipmentChip: equipment,
                customEquipment: equipment === 'Other' ? customEquipment : '',
                equipmentType,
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
        <div className="border border-primary/20 bg-primary/5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <p className="font-bold text-black dark:text-white-light">Add your truck & revenue share</p>
                    <p className="mt-1 text-sm text-white-dark">Finish this before moving to paid billing.</p>
                </div>
                <button type="button" className="text-sm font-semibold text-white-dark underline" onClick={() => void dismiss()} disabled={pending}>
                    Dismiss
                </button>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {EQUIPMENT_CHIP_TYPES.map((type) => (
                    <button
                        key={type}
                        type="button"
                        className={`rounded-md border px-2 py-2 text-center text-xs font-bold ${equipment === type ? 'border-primary bg-primary text-white' : type === 'Other' ? 'border-dashed border-[#e0e6ed] text-white-dark' : 'border-[#e0e6ed] text-white-dark'}`}
                        onClick={() => setEquipment(type)}
                    >
                        {type}
                    </button>
                ))}
            </div>
            {equipment === 'Other' ? (
                <input
                    className="form-input mt-3"
                    placeholder="Enter custom equipment type"
                    value={customEquipment}
                    onChange={(event) => setCustomEquipment(event.target.value)}
                />
            ) : null}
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