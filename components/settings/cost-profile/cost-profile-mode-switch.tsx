'use client';

import React from 'react';
import type { CostProfileMode } from '@/lib/cost-profile/types';

export function CostProfileModeSwitch({ mode, onChange, disabled }: { mode: CostProfileMode; onChange: (mode: CostProfileMode) => void; disabled?: boolean }) {
    return (
        <div className="inline-flex h-10 w-full max-w-[348px] shrink-0 rounded-md bg-[#f1f2f3] p-1 dark:bg-[#121e32] sm:w-auto">
            <button
                type="button"
                disabled={disabled}
                onClick={() => onChange('solo')}
                className={`h-8 flex-1 rounded-[5px] px-3 text-[13px] font-bold transition sm:min-w-[160px] ${
                    mode === 'solo' ? 'bg-primary text-white shadow' : 'font-semibold text-[#3b3f5c] hover:text-primary dark:text-[#a0a8c0] dark:hover:text-[#7c93ff]'
                }`}
            >
                Solo Driver (Quick)
            </button>
            <button
                type="button"
                disabled={disabled}
                onClick={() => onChange('fleet')}
                className={`h-8 flex-1 rounded-[5px] px-3 text-[13px] transition sm:min-w-[180px] ${
                    mode === 'fleet' ? 'bg-primary text-[13px] font-bold text-white shadow' : 'font-semibold text-[#3b3f5c] hover:text-primary dark:text-[#a0a8c0] dark:hover:text-[#7c93ff]'
                }`}
            >
                Fleet Breakdown (Full)
            </button>
        </div>
    );
}