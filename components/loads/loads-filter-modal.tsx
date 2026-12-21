'use client';

import { LoadsFilterCalendar, formatFilterDisplayDate } from '@/components/loads/loads-filter-calendar';
import IconArrowDown from '@/components/icon/icon-arrow-backward';
import IconX from '@/components/icon/icon-x';
import {
    DEFAULT_LOADS_APPLIED_FILTERS,
    LOADS_FILTER_DATE_LABELS,
    LOADS_FILTER_MODAL_DATE_PRESETS,
    validateCustomDateRange,
    type LoadsAppliedFilters,
    type LoadsDatePreset,
    type LoadsSortOrder,
} from '@/lib/loads/filters';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import type { AppRole } from '@/lib/auth/access';
import {
    LOADS_FILTER_COLUMN_ROWS,
    isLoadsColumnOfferedInPicker,
    loadsColumnPickerLabel,
    type LoadsColumnVisibility,
    type LoadsToggleableColumnId,
} from '@/lib/loads/column-visibility';
import { isLoadsToggleableColumn, LOADS_ANCHOR_COLUMN } from '@/lib/loads/column-visibility';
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

function parseIso(value: string | null): { year: number; month: number; day: number } | null {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }
    const [y, m, d] = value.split('-').map(Number);
    return { year: y, month: m - 1, day: d };
}

function formatSelectedRangeHeadline(from: string | null, to: string | null): string {
    if (!from && !to) {
        return 'Select a date range';
    }
    if (from && (!to || from === to)) {
        return formatFilterDisplayDate(from);
    }
    if (!from && to) {
        return formatFilterDisplayDate(to);
    }
    const fromParts = parseIso(from);
    const toParts = parseIso(to);
    if (fromParts && toParts && fromParts.year === toParts.year) {
        const fromShort = new Date(fromParts.year, fromParts.month, fromParts.day).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
        });
        return `${fromShort} – ${formatFilterDisplayDate(to)}`;
    }
    return `${formatFilterDisplayDate(from)} – ${formatFilterDisplayDate(to)}`;
}

function selectedRangeDayCount(from: string | null, to: string | null): number | null {
    const a = parseIso(from);
    const b = parseIso(to);
    if (!a || !b) {
        return null;
    }
    const start = new Date(a.year, a.month, a.day).getTime();
    const end = new Date(b.year, b.month, b.day).getTime();
    if (end < start) {
        return null;
    }
    return Math.round((end - start) / 86_400_000) + 1;
}

function SelectedRangeSummary({ draft }: { draft: LoadsAppliedFilters }) {
    const headline = formatSelectedRangeHeadline(draft.customFrom, draft.customTo);
    const days = selectedRangeDayCount(draft.customFrom, draft.customTo);
    const typeLabel = draft.datePreset === 'custom' ? 'Custom range' : LOADS_FILTER_DATE_LABELS[draft.datePreset];

    return (
        <div className="flex flex-col justify-center rounded-md border border-white-light bg-[#fafafa] p-4 dark:border-[#17263c] dark:bg-[#060818]">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-white-dark">Selected range</p>
            <p className="text-base font-bold text-black dark:text-white-light">{headline}</p>
            {days ? <p className="mt-1 text-sm font-semibold text-primary">{days} days</p> : null}
            <p className="mt-2 text-xs text-white-dark">{typeLabel}</p>
        </div>
    );
}

function ColumnVisibilityRow({
    label,
    checked,
    locked,
    onChange,
}: {
    label: string;
    checked: boolean;
    locked?: boolean;
    onChange?: (next: boolean) => void;
}) {
    return (
        <label
            className={`flex min-h-[44px] items-center gap-3 rounded-md border px-3 py-2 ${
                locked
                    ? 'cursor-default border-white-light/80 bg-[#f6f8fa] dark:border-[#17263c] dark:bg-[#1a2941]/60'
                    : 'cursor-pointer border-white-light bg-white dark:border-[#17263c] dark:bg-black'
            }`}
        >
            <input
                type="checkbox"
                className="form-checkbox h-5 w-5 shrink-0 rounded border-white-light text-primary disabled:opacity-80"
                checked={checked}
                disabled={locked}
                onChange={(event) => onChange?.(event.target.checked)}
            />
            <span className={`text-sm font-semibold ${locked ? 'text-white-dark' : 'text-black dark:text-white-light'}`}>{label}</span>
            {locked ? <span className="ms-auto text-xs font-semibold text-white-dark">Always on</span> : null}
        </label>
    );
}

export function LoadsFilterModal({
    open,
    applied,
    onClose,
    onApply,
    forceVisible = false,
    role = null,
    columnVisibility,
    onColumnVisibilityChange,
    onResetTableColumns,
}: {
    open: boolean;
    applied: LoadsAppliedFilters;
    onClose: () => void;
    onApply: (next: LoadsAppliedFilters) => void;
    /** SSR/visual fixtures: skip enter transitions so the open panel paints in screenshots. */
    forceVisible?: boolean;
    role?: AppRole | null;
    columnVisibility?: LoadsColumnVisibility;
    onColumnVisibilityChange?: (columnId: LoadsToggleableColumnId, visible: boolean) => void;
    onResetTableColumns?: () => void;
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

    const panelScroll = (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
            <div className="space-y-5">
                <div>
                    <p className="mb-2 text-sm font-bold text-black dark:text-white-light">Sort by Date</p>
                    <SortToggle value={draft.sortOrder} onChange={(sortOrder) => setDraft((current) => ({ ...current, sortOrder }))} />
                </div>
                <div>
                    <p className="mb-2 text-sm font-bold text-black dark:text-white-light">Date Range</p>
                    <div className="flex flex-wrap gap-2 md:gap-1.5">
                        {LOADS_FILTER_MODAL_DATE_PRESETS.map((preset) => {
                            const active = draft.datePreset === preset;
                            return (
                                <button
                                    key={preset}
                                    type="button"
                                    className={`min-h-[36px] shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold md:px-2.5 ${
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
                <div>
                    <p className="mb-2 text-sm font-bold text-black dark:text-white-light">Custom Date Range</p>
                    <div className="grid grid-cols-2 gap-2.5">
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
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
                    <LoadsFilterCalendar month={calendarMonth} onMonthChange={setCalendarMonth} rangeFrom={draft.customFrom} rangeTo={draft.customTo} onSelectDay={selectDay} />
                    <div className="hidden md:block">
                        <SelectedRangeSummary draft={draft} />
                    </div>
                </div>
                {columnVisibility && onColumnVisibilityChange ? (
                    <div>
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-bold text-black dark:text-white-light">Columns</p>
                            {onResetTableColumns ? (
                                <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={onResetTableColumns}>
                                    Reset columns
                                </button>
                            ) : null}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {LOADS_FILTER_COLUMN_ROWS.filter((columnId) => isLoadsColumnOfferedInPicker(columnId, role)).map((columnId) => {
                                const locked = columnId === LOADS_ANCHOR_COLUMN;
                                const checked = locked ? true : columnVisibility[columnId];
                                return (
                                    <ColumnVisibilityRow
                                        key={columnId}
                                        label={loadsColumnPickerLabel(columnId)}
                                        checked={checked}
                                        locked={locked}
                                        onChange={
                                            locked || !isLoadsToggleableColumn(columnId)
                                                ? undefined
                                                : (visible) => onColumnVisibilityChange(columnId, visible)
                                        }
                                    />
                                );
                            })}
                        </div>
                    </div>
                ) : null}
            </div>
        </div>
    );

    const panelContent = (
        <>
            <FilterModalHeader title="Filters" onClose={onClose} staticTitle={forceVisible} />
            {panelScroll}
            <FilterModalFooter onReset={reset} onApply={apply} />
        </>
    );

    const panelClass =
        'panel flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-lg border-0 p-0 text-black dark:text-white-dark md:max-w-[650px]';

    if (!open) {
        return null;
    }

    const staticModal = (
        <div className="fixed inset-0 z-[999]" role="dialog" aria-modal="true" aria-label="Filters">
            <div className="absolute inset-0 bg-[black]/60" />
            <div className="absolute inset-0 flex items-center justify-center overflow-y-auto p-4">
                <div className={panelClass}>{panelContent}</div>
            </div>
        </div>
    );

    if (forceVisible) {
        return staticModal;
    }

    const panel = <DialogPanel className={panelClass}>{panelContent}</DialogPanel>;

    const dialogModal = (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={onClose} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 flex items-center justify-center overflow-y-auto p-4">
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
            </Dialog>
        </Transition>
    );

    return <BodyPortal enabled>{dialogModal}</BodyPortal>;
}

function FilterModalHeader({ title, onClose, staticTitle = false }: { title: string; onClose: () => void; staticTitle?: boolean }) {
    return (
        <div className="flex shrink-0 items-center justify-between border-b border-white-light bg-[#fbfbfb] py-3 ltr:pl-5 ltr:pr-3 rtl:pl-3 rtl:pr-5 dark:border-[#17263c] dark:bg-[#121c2c]">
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
        <div className={`min-w-0 ${showError ? 'has-error' : ''}`}>
            <label className="mb-1 block text-sm font-semibold text-black dark:text-white-light">{label}</label>
            <input
                type="date"
                className="form-input w-full min-w-0"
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
        <div className="flex shrink-0 items-center justify-between border-t border-white-light bg-[#fbfbfb] px-5 py-4 dark:border-[#17263c] dark:bg-[#121c2c]">
            <button type="button" className="btn btn-outline-primary min-h-[44px]" onClick={onReset}>
                Reset
            </button>
            <button type="button" className="btn btn-primary min-h-[44px]" onClick={onApply}>
                Apply Filters
            </button>
        </div>
    );
}