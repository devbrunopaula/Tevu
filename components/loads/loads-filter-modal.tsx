'use client';

import { LoadsFilterCalendar, formatFilterDisplayDate } from '@/components/loads/loads-filter-calendar';
import IconArrowDown from '@/components/icon/icon-arrow-backward';
import IconX from '@/components/icon/icon-x';
import {
    DEFAULT_LOADS_APPLIED_FILTERS,
    LOADS_FILTER_DATE_LABELS,
    LOADS_FILTER_DATE_PRESETS,
    validateCustomDateRange,
    type LoadsAppliedFilters,
    type LoadsDatePreset,
    type LoadsSortOrder,
} from '@/lib/loads/filters';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

function BodyPortal({ children, enabled }: { children: ReactNode; enabled: boolean }) {
    const [target, setTarget] = useState<HTMLElement | null>(null);
    useEffect(() => {
        if (enabled) {
            setTarget(document.body);
        }
    }, [enabled]);
    if (!enabled || !target) {
        return <>{children}</>;
    }
    return createPortal(children, target);
}

function SortToggle({ value, onChange }: { value: LoadsSortOrder; onChange: (next: LoadsSortOrder) => void }) {
    const item = (id: LoadsSortOrder, label: string, icon: 'down' | 'up') => {
        const active = value === id;
        return (
            <button
                type="button"
                className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md border px-3 text-sm font-semibold ${
                    active ? 'border-primary bg-primary text-white' : 'border-white-light bg-white text-black dark:border-[#17263c] dark:bg-black dark:text-white-light'
                }`}
                onClick={() => onChange(id)}
            >
                <span className={icon === 'up' ? 'rotate-90' : '-rotate-90'} aria-hidden>
                    <IconArrowDown className="h-4 w-4" />
                </span>
                {label}
            </button>
        );
    };
    return (
        <div className="grid grid-cols-2 gap-2">
            {item('newest', 'Newest', 'down')}
            {item('oldest', 'Oldest', 'up')}
        </div>
    );
}

export function LoadsFilterModal({
    open,
    applied,
    onClose,
    onApply,
    forceVisible = false,
}: {
    open: boolean;
    applied: LoadsAppliedFilters;
    onClose: () => void;
    onApply: (next: LoadsAppliedFilters) => void;
    /** SSR/visual fixtures: skip enter transitions so the open panel paints in screenshots. */
    forceVisible?: boolean;
}) {
    const [draft, setDraft] = useState<LoadsAppliedFilters>(applied);
    const [calendarMonth, setCalendarMonth] = useState(() => {
        const anchor = applied.customFrom ?? applied.customTo;
        if (anchor && /^\d{4}-\d{2}-\d{2}$/.test(anchor)) {
            const [y, m] = anchor.split('-').map(Number);
            return new Date(y, m - 1, 1);
        }
        return new Date();
    });
    const [rangeError, setRangeError] = useState<string | null>(null);
    const [touchedRange, setTouchedRange] = useState(false);

    useEffect(() => {
        if (open) {
            setDraft(applied);
            setRangeError(null);
            setTouchedRange(false);
            const anchor = applied.customFrom ?? applied.customTo;
            if (anchor) {
                const [y, m] = anchor.split('-').map(Number);
                setCalendarMonth(new Date(y, m - 1, 1));
            } else {
                setCalendarMonth(new Date());
            }
        }
    }, [open, applied]);

    const setPreset = (preset: LoadsDatePreset) => {
        setDraft((current) => ({ ...current, datePreset: preset }));
        if (preset !== 'custom') {
            setRangeError(null);
        }
    };

    const selectDay = (iso: string) => {
        setDraft((current) => {
            const { customFrom, customTo, datePreset } = current;
            if (datePreset !== 'custom') {
                return { ...current, datePreset: 'custom', customFrom: iso, customTo: iso };
            }
            if (!customFrom || (customFrom && customTo)) {
                return { ...current, customFrom: iso, customTo: null };
            }
            if (iso < customFrom) {
                return { ...current, customFrom: iso, customTo: customFrom };
            }
            return { ...current, customTo: iso };
        });
        setTouchedRange(true);
    };

    const apply = () => {
        const error = draft.datePreset === 'custom' ? validateCustomDateRange(draft.customFrom, draft.customTo) : null;
        if (error) {
            setRangeError(error);
            setTouchedRange(true);
            return;
        }
        onApply(draft);
        onClose();
    };

    const reset = () => {
        setDraft({ ...DEFAULT_LOADS_APPLIED_FILTERS });
        setRangeError(null);
        setTouchedRange(false);
    };

    const panelBody = (
        <>
            <FilterModalHeader title="Filters" onClose={onClose} staticTitle={forceVisible} />
            <div className="space-y-5 p-5">
                <div>
                    <p className="mb-2 text-sm font-bold text-black dark:text-white-light">Sort by Date</p>
                    <SortToggle value={draft.sortOrder} onChange={(sortOrder) => setDraft((current) => ({ ...current, sortOrder }))} />
                </div>
                <div>
                    <p className="mb-2 text-sm font-bold text-black dark:text-white-light">Date Range</p>
                    <div className="flex flex-wrap gap-2">
                        {LOADS_FILTER_DATE_PRESETS.map((preset) => {
                            const active = draft.datePreset === preset;
                            return (
                                <button
                                    key={preset}
                                    type="button"
                                    className={`min-h-[36px] rounded-full px-3 text-xs font-semibold ${
                                        active ? 'bg-primary text-white' : 'border border-white-light bg-white text-black dark:border-[#17263c] dark:bg-black dark:text-white-light'
                                    }`}
                                    onClick={() => setPreset(preset)}
                                >
                                    {LOADS_FILTER_DATE_LABELS[preset]}
                                </button>
                            );
                        })}
                    </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <DateField
                        label="From"
                        value={draft.customFrom}
                        display={formatFilterDisplayDate(draft.customFrom)}
                        error={touchedRange ? rangeError : null}
                        onChange={(customFrom) => {
                            setDraft((current) => ({ ...current, datePreset: 'custom', customFrom }));
                            setTouchedRange(true);
                        }}
                    />
                    <DateField
                        label="To"
                        value={draft.customTo}
                        display={formatFilterDisplayDate(draft.customTo)}
                        error={touchedRange ? rangeError : null}
                        onChange={(customTo) => {
                            setDraft((current) => ({ ...current, datePreset: 'custom', customTo }));
                            setTouchedRange(true);
                        }}
                    />
                </div>
                <LoadsFilterCalendar month={calendarMonth} onMonthChange={setCalendarMonth} rangeFrom={draft.customFrom} rangeTo={draft.customTo} onSelectDay={selectDay} />
            </div>
            <FilterModalFooter onReset={reset} onApply={apply} />
        </>
    );

    const panelClass = 'panel w-full max-w-md overflow-hidden rounded-lg border-0 p-0 text-black dark:text-white-dark sm:max-w-lg';

    if (!open) {
        return null;
    }

    const staticModal = (
        <div className="fixed inset-0 z-[999]" role="dialog" aria-modal="true" aria-label="Filters">
            <div className="absolute inset-0 bg-[black]/60" />
            <div className="absolute inset-0 overflow-y-auto">
                <div className="flex min-h-full items-center justify-center p-4">
                    <div className={panelClass}>{panelBody}</div>
                </div>
            </div>
        </div>
    );

    if (forceVisible) {
        return staticModal;
    }

    const panel = <DialogPanel className={panelClass}>{panelBody}</DialogPanel>;

    const dialogModal = (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={onClose} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center p-4">
                        <TransitionChild
                            as={Fragment}
                            enter="ease-out duration-200"
                            enterFrom="opacity-0 scale-95"
                            enterTo="opacity-100 scale-100"
                            leave="ease-in duration-150"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-95"
                        >
                            {panel}
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );

    return <BodyPortal enabled>{dialogModal}</BodyPortal>;
}

function FilterModalHeader({ title, onClose, staticTitle = false }: { title: string; onClose: () => void; staticTitle?: boolean }) {
    return (
        <div className="flex items-center justify-between bg-[#fbfbfb] py-3 ltr:pl-5 ltr:pr-3 rtl:pl-3 rtl:pr-5 dark:bg-[#121c2c]">
            {staticTitle ? <h2 className="text-lg font-medium">{title}</h2> : <DialogTitle className="text-lg font-medium">{title}</DialogTitle>}
            <button type="button" className="text-white-dark hover:text-dark dark:hover:text-white-light" aria-label="Close filters" onClick={onClose}>
                <IconX />
            </button>
        </div>
    );
}

function DateField({
    label,
    value,
    display,
    error,
    onChange,
}: {
    label: string;
    value: string | null;
    display: string;
    error: string | null;
    onChange: (iso: string) => void;
}) {
    const showError = Boolean(error);
    return (
        <div className={showError ? 'has-error' : ''}>
            <label className="mb-1 block text-sm font-semibold text-black dark:text-white-light">{label}</label>
            <input
                type="date"
                className="form-input"
                value={value ?? ''}
                onChange={(event) => onChange(event.target.value)}
                aria-invalid={showError}
            />
            {display ? <p className="mt-1 text-xs text-white-dark">{display}</p> : null}
            {showError ? (
                <p className="mt-1 text-xs text-danger" role="alert">
                    {error}
                </p>
            ) : null}
        </div>
    );
}

function FilterModalFooter({ onReset, onApply }: { onReset: () => void; onApply: () => void }) {
    return (
        <div className="flex items-center justify-between border-t border-white-light bg-[#fbfbfb] px-5 py-4 dark:border-[#17263c] dark:bg-[#121c2c]">
            <button type="button" className="btn btn-outline-primary min-h-[44px]" onClick={onReset}>
                Reset
            </button>
            <button type="button" className="btn btn-primary min-h-[44px]" onClick={onApply}>
                Apply Filters
            </button>
        </div>
    );
}