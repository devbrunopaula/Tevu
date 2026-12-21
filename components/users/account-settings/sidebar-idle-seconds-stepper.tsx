'use client';

import {
    MAX_SIDEBAR_IDLE_SECONDS,
    MIN_SIDEBAR_IDLE_SECONDS,
    stepSidebarIdleSeconds,
    validateSidebarIdleSecondsInput,
} from '@/lib/navigation/sidebar-idle';
import React, { useId } from 'react';

export type SidebarIdleSaveStatus = 'idle' | 'saving' | 'saved';

type SidebarIdleSecondsStepperProps = {
    ariaLabel: string;
    secondsLabel: string;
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
    secondsLabel,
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
    const atMin = committedSeconds <= MIN_SIDEBAR_IDLE_SECONDS;
    const atMax = committedSeconds >= MAX_SIDEBAR_IDLE_SECONDS;

    const commitFromKeyboard = (raw: string) => {
        const parsed = validateSidebarIdleSecondsInput(raw);
        if (parsed.ok) {
            onCommitInput(raw);
        }
    };

    return (
        <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
                <div className="flex w-auto shrink-0 items-stretch rounded-md shadow-sm" role="group" aria-label={ariaLabel}>
                    <button
                        type="button"
                        className="btn btn-outline-primary rounded-none rounded-l-md border-r-0 px-0 py-0 min-h-11 min-w-11 sm:min-h-10 sm:min-w-10"
                        aria-label={decrementLabel}
                        disabled={atMin}
                        onClick={() => onStep(stepSidebarIdleSeconds(committedSeconds, -1))}
                    >
                        <span className="text-lg leading-none font-semibold" aria-hidden>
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
                        className={`form-input touchspin-input w-14 shrink-0 rounded-none border-x-0 px-1 py-2 text-center text-base font-semibold tabular-nums md:text-sm ${error ? 'border-danger' : ''}`}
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
                        className="btn btn-outline-primary rounded-none rounded-r-md border-l-0 px-0 py-0 min-h-11 min-w-11 sm:min-h-10 sm:min-w-10"
                        aria-label={incrementLabel}
                        disabled={atMax}
                        onClick={() => onStep(stepSidebarIdleSeconds(committedSeconds, 1))}
                    >
                        <span className="text-lg leading-none font-semibold" aria-hidden>
                            +
                        </span>
                    </button>
                </div>
                <span className="text-sm font-medium text-white-dark dark:text-white-dark">{secondsLabel}</span>
                <span className="relative inline-flex h-5 min-w-[5.5rem] items-center justify-start overflow-hidden" aria-live="polite" aria-atomic="true">
                    {saveStatus === 'saving' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-white-dark motion-safe:animate-pulse">
                            <span className="inline-block h-3 w-3 rounded-full border-2 border-white-dark/30 border-t-primary dark:border-white-dark/20 dark:border-t-primary" />
                            {savingLabel}
                        </span>
                    ) : null}
                    {saveStatus === 'saved' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-success motion-safe:animate-[fadeSaved_2s_ease-out_forwards]">
                            <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                                <path
                                    fillRule="evenodd"
                                    d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                    clipRule="evenodd"
                                />
                            </svg>
                            {savedLabel}
                        </span>
                    ) : null}
                </span>
            </div>
            {error ? <p className="text-sm text-danger">{error}</p> : null}
        </div>
    );
}