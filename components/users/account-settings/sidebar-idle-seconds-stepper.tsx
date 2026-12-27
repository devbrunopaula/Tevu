'use client';

import {
    MAX_SIDEBAR_IDLE_SECONDS,
    MIN_SIDEBAR_IDLE_SECONDS,
    stepSidebarIdleSeconds,
    validateSidebarIdleSecondsInput,
} from '@/lib/navigation/sidebar-idle';
import React, { useId, useState } from 'react';

const PRESS_FLASH_MS = 250;

export type SidebarIdleSaveStatus = 'idle' | 'saving' | 'saved';

type SidebarIdleSecondsStepperProps = {
    ariaLabel: string;
    ariaDescribedBy?: string;
    savingLabel: string;
    savedLabel: string;
    decrementLabel: string;
    incrementLabel: string;
    inputValue: string;
    committedSeconds: number;
    saveStatus: SidebarIdleSaveStatus;
    error: string;
    onInputChange: (value: string) => void;
    onCommitInput: (raw: string) => void;
    onStep: (nextSeconds: number) => void;
};

export function SidebarIdleSecondsStepper({
    ariaLabel,
    ariaDescribedBy,
    savingLabel,
    savedLabel,
    decrementLabel,
    incrementLabel,
    inputValue,
    committedSeconds,
    saveStatus,
    error,
    onInputChange,
    onCommitInput,
    onStep,
}: SidebarIdleSecondsStepperProps) {
    const inputId = useId();
    const [pressFlash, setPressFlash] = useState<'dec' | 'inc' | null>(null);
    const atMin = committedSeconds <= MIN_SIDEBAR_IDLE_SECONDS;
    const atMax = committedSeconds >= MAX_SIDEBAR_IDLE_SECONDS;

    const flashPress = (side: 'dec' | 'inc') => {
        setPressFlash(side);
        window.setTimeout(() => setPressFlash(null), PRESS_FLASH_MS);
    };

    const commitFromKeyboard = (raw: string) => {
        const parsed = validateSidebarIdleSecondsInput(raw);
        if (parsed.ok) {
            onCommitInput(raw);
        }
    };

    const groupBorderState = error ? 'touchspin-group-danger' : saveStatus === 'saved' ? 'touchspin-group-saved' : '';

    return (
        <div className="inline-flex w-auto max-w-full flex-col items-end gap-1">
            <div className="inline-flex flex-col items-stretch">
                <div
                    className={`touchspin-group flex w-auto shrink-0 items-stretch overflow-hidden rounded-md transition-colors duration-300 ${groupBorderState}`}
                    role="group"
                    aria-label={ariaLabel}
                >
                    <button
                        type="button"
                        className={`touchspin-btn touchspin-btn-decrement btn btn-outline-primary min-h-11 min-w-9 px-1.5 py-0 sm:min-h-10 ${
                            pressFlash === 'dec' ? 'touchspin-btn-flash-dec' : ''
                        }`}
                        aria-label={decrementLabel}
                        disabled={atMin}
                        onClick={() => {
                            flashPress('dec');
                            onStep(stepSidebarIdleSeconds(committedSeconds, -1));
                        }}
                    >
                        <span className="text-base leading-none font-semibold" aria-hidden>
                            −
                        </span>
                    </button>
                    <input
                        id={inputId}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        aria-label={ariaLabel}
                        aria-describedby={ariaDescribedBy}
                        className="touchspin-input form-input w-12 shrink-0 px-0.5 py-2 text-center text-[13px] font-semibold leading-none tabular-nums md:text-xs"
                        value={inputValue}
                        onChange={(event) => onInputChange(event.target.value)}
                        onBlur={() => onCommitInput(inputValue)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                                event.preventDefault();
                                commitFromKeyboard(inputValue);
                                onCommitInput(inputValue);
                            }
                        }}
                    />
                    <button
                        type="button"
                        className={`touchspin-btn touchspin-btn-increment btn btn-outline-primary min-h-11 min-w-9 px-1.5 py-0 sm:min-h-10 ${
                            pressFlash === 'inc' ? 'touchspin-btn-flash-inc' : ''
                        }`}
                        aria-label={incrementLabel}
                        disabled={atMax}
                        onClick={() => {
                            flashPress('inc');
                            onStep(stepSidebarIdleSeconds(committedSeconds, 1));
                        }}
                    >
                        <span className="text-base leading-none font-semibold" aria-hidden>
                            +
                        </span>
                    </button>
                </div>
                <div className="flex w-full items-start">
                    <span className="min-w-9 shrink-0" aria-hidden />
                    <div
                        className="flex min-h-4 w-12 shrink-0 items-center justify-center overflow-hidden text-center"
                        aria-live="polite"
                        aria-atomic="true"
                    >
                        {saveStatus === 'saving' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] leading-none text-white-dark motion-safe:animate-pulse">
                                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-white-dark/30 border-t-primary dark:border-white-dark/20 dark:border-t-primary" />
                                {savingLabel}
                            </span>
                        ) : null}
                        {saveStatus === 'saved' ? (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold leading-none text-success motion-safe:animate-[fadeSaved_2s_ease-out_forwards]">
                                <svg className="h-3 w-3 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                                    <path
                                        fillRule="evenodd"
                                        d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                        clipRule="evenodd"
                                    />
                                </svg>
                                {savedLabel}
                            </span>
                        ) : null}
                    </div>
                    <span className="min-w-9 shrink-0" aria-hidden />
                </div>
            </div>
            {error ? <p className="text-right text-sm text-danger">{error}</p> : null}
        </div>
    );
}