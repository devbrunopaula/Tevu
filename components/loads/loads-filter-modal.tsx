'use client';

import { LoadsFilterCalendar, formatFilterDisplayDate } from '@/components/loads/loads-filter-calendar';
import IconCalendar from '@/components/icon/icon-calendar';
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
import type { AppRole } from '@/lib/auth/access';
import {
    LOADS_FILTER_COLUMN_ROWS,
    isLoadsColumnOfferedInPicker,
    loadsColumnPickerLabel,
    type LoadsColumnVisibility,
    type LoadsToggleableColumnId,
} from '@/lib/loads/column-visibility';
import { isLoadsToggleableColumn, LOADS_ANCHOR_COLUMN } from '@/lib/loads/column-visibility';
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';

function SortControl({ value, onChange }: { value: LoadsSortOrder; onChange: (next: LoadsSortOrder) => void }) {
    const item = (id: LoadsSortOrder, label: string, arrow: string) => {
        const active = value === id;
        return (
            <button
                type="button"
                className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[5px] text-sm font-semibold ${
                    active ? 'bg-[#4361ee] text-white' : 'text-[#3b3f5c] dark:text-[#a0a8c0]'
                }`}
                onClick={() => onChange(id)}
            >
                <span aria-hidden>{arrow}</span>
                {label}
            </button>
        );
    };
    return (
        <div className="inline-flex h-[38px] w-[220px] items-center rounded-[6px] border border-[#e0e6ed] bg-[#f6f8fa] p-[3px] dark:border-[#1b2e4b] dark:bg-[#121e32]">
            {item('newest', 'Newest', '↓')}
            {item('oldest', 'Oldest', '↑')}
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
        <div className="rounded-[6px] bg-[#f6f8fa] p-4 dark:bg-[#1a2941]">
            <p className="text-xs font-semibold text-[#888ea8]">Selected range</p>
            <p className="mt-1 text-sm font-bold text-[#0e1726] dark:text-white-light">{headline}</p>
            <p className="mt-1 text-xs text-[#3b3f5c] dark:text-white-dark">
                {days ? `${days} days · ` : ''}
                {typeLabel}
            </p>
            <p className="mt-2 text-xs text-[#888ea8]">Tap a start date, then an end date.</p>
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
    anchorRef,
    applied,
    onClose,
    onApply,
    role = null,
    columnVisibility,
    onColumnVisibilityChange,
    onResetTableColumns,
    forceVisible = false,
}: {
    open: boolean;
    anchorRef?: RefObject<HTMLButtonElement | null>;
    applied: LoadsAppliedFilters;
    /** Static markup for screenshot fixtures. The live panel stays anchored to the Filter button. */
    onClose: () => void;
    onApply: (next: LoadsAppliedFilters) => void;
    role?: AppRole | null;
    columnVisibility?: LoadsColumnVisibility;
    onColumnVisibilityChange?: (columnId: LoadsToggleableColumnId, visible: boolean) => void;
    onResetTableColumns?: () => void;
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
    const [activeField, setActiveField] = useState<'from' | 'to'>('from');
    const [position, setPosition] = useState<{ top: number; right: number; maxHeight: number } | null>(null);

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

    useLayoutEffect(() => {
        if (!open) {
            return;
        }
        const place = () => {
            const rect = anchorRef?.current?.getBoundingClientRect();
            const top = rect ? rect.bottom + 8 : 72;
            const right = rect ? Math.max(12, window.innerWidth - rect.right) : 12;
            const available = window.innerHeight - top - 12;
            setPosition({ top, right, maxHeight: Math.max(280, Math.min(670, available)) });
        };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', place, true);
        };
    }, [anchorRef, open]);

    useEffect(() => {
        if (!open) {
            return;
        }
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };
        const onPointer = (event: MouseEvent) => {
            const target = event.target as Node | null;
            if (!target) {
                return;
            }
            if (anchorRef?.current?.contains(target)) {
                return;
            }
            const panel = document.getElementById('loads-filter-panel');
            if (panel?.contains(target)) {
                return;
            }
            onClose();
        };
        document.addEventListener('keydown', onKey);
        document.addEventListener('mousedown', onPointer);
        return () => {
            document.removeEventListener('keydown', onKey);
            document.removeEventListener('mousedown', onPointer);
        };
    }, [anchorRef, onClose, open]);

    const setPreset = (preset: LoadsDatePreset) => {
        setDraft((current) => ({ ...current, datePreset: preset }));
        if (preset !== 'custom') {
            setRangeError(null);
        }
    };

    const selectDay = (iso: string) => {
        setDraft((current) => {
            const { customFrom, customTo, datePreset } = current;
            if (datePreset !== 'custom' || activeField === 'from') {
                if (datePreset !== 'custom' || !customFrom || (customFrom && customTo && activeField === 'from')) {
                    return { ...current, datePreset: 'custom', customFrom: iso, customTo: activeField === 'to' ? current.customTo : null };
                }
            }
            if (activeField === 'to') {
                if (customFrom && iso < customFrom) {
                    return { ...current, datePreset: 'custom', customFrom: iso, customTo: customFrom };
                }
                return { ...current, datePreset: 'custom', customTo: iso };
            }
            if (!customFrom || (customFrom && customTo)) {
                return { ...current, datePreset: 'custom', customFrom: iso, customTo: null };
            }
            if (iso < customFrom) {
                return { ...current, datePreset: 'custom', customFrom: iso, customTo: customFrom };
            }
            return { ...current, datePreset: 'custom', customTo: iso };
        });
        setTouchedRange(true);
        setActiveField((current) => (current === 'from' ? 'to' : 'from'));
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

    if (!open || (!forceVisible && (typeof document === 'undefined' || !position))) {
        return null;
    }

    const placed = position ?? { top: 72, right: 12, maxHeight: 640 };
    const panel = (
        <div
            id="loads-filter-panel"
            role="dialog"
            aria-label="Filters"
            className="fixed z-[80] w-[min(620px,calc(100vw-24px))] overflow-hidden rounded-[8px] border border-[#e0e6ed] bg-white text-[#0e1726] shadow-[0px_10px_12px_rgba(14,23,38,0.16)] dark:border-[#17263c] dark:bg-[#0e1726] dark:text-white-light"
            style={{
                top: placed.top,
                right: placed.right,
                height: draft.datePreset === 'custom' ? placed.maxHeight : undefined,
                maxHeight: placed.maxHeight,
                display: 'grid',
                gridTemplateRows: 'auto minmax(0, 1fr) auto',
                overflow: 'hidden',
            }}
        >
            <div className="flex shrink-0 items-center justify-between border-b border-[#ebedf2] px-5 py-3 dark:border-[#17263c]">
                <h2 className="text-base font-bold">Filters</h2>
                <button type="button" className="text-[#888ea8] hover:text-[#0e1726] dark:hover:text-white-light" aria-label="Close filters" onClick={onClose}>
                    <IconX className="h-4 w-4" />
                </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4" style={{ minHeight: 0, overflowY: 'auto' }}>
                <div className="space-y-4">
                    <div>
                        <p className="mb-2 text-[13px] font-semibold">Sort by Date</p>
                        <SortControl value={draft.sortOrder} onChange={(sortOrder) => setDraft((current) => ({ ...current, sortOrder }))} />
                    </div>
                    <div>
                        <p className="mb-2 text-[13px] font-semibold">Date Range</p>
                        <div className="flex flex-wrap gap-1.5">
                            {LOADS_FILTER_MODAL_DATE_PRESETS.map((preset) => {
                                const active = draft.datePreset === preset;
                                return (
                                    <button
                                        key={preset}
                                        type="button"
                                        className={`h-8 shrink-0 rounded-full px-2.5 text-[13px] font-semibold ${
                                            active ? 'border border-[#4361ee] bg-[#4361ee] text-white' : 'border border-[#e0e6ed] bg-white text-[#3b3f5c] dark:border-[#17263c] dark:bg-black dark:text-white-light'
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
                        <p className="mb-2 text-[13px] font-semibold">Custom Date Range</p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <DateField
                                label="From"
                                display={formatFilterDisplayDate(draft.customFrom) || 'Select a date'}
                                active={activeField === 'from'}
                                error={touchedRange ? rangeError : null}
                                onOpen={() => {
                                    setActiveField('from');
                                    setPreset('custom');
                                }}
                            />
                            <DateField
                                label="To"
                                display={formatFilterDisplayDate(draft.customTo) || 'Select a date'}
                                active={activeField === 'to'}
                                error={touchedRange ? rangeError : null}
                                onOpen={() => {
                                    setActiveField('to');
                                    setPreset('custom');
                                }}
                            />
                        </div>
                    </div>
                    {draft.datePreset === 'custom' ? (
                        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[308px_minmax(0,1fr)]">
                            <LoadsFilterCalendar
                                month={calendarMonth}
                                onMonthChange={setCalendarMonth}
                                rangeFrom={draft.customFrom}
                                rangeTo={draft.customTo}
                                onSelectDay={selectDay}
                            />
                            <SelectedRangeSummary draft={draft} />
                        </div>
                    ) : null}
                    {columnVisibility && onColumnVisibilityChange ? (
                        <div>
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <p className="text-[13px] font-semibold">Columns</p>
                                {onResetTableColumns ? (
                                    <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={onResetTableColumns}>
                                        Reset Defaults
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
            <div className="flex shrink-0 items-center justify-end gap-3 border-t border-[#ebedf2] px-5 py-3 dark:border-[#17263c]">
                <button type="button" className="btn btn-outline-primary h-9 min-h-9 px-4" onClick={reset}>
                    Reset
                </button>
                <button type="button" className="btn btn-primary h-9 min-h-9 px-4" onClick={apply}>
                    Apply Filters
                </button>
            </div>
        </div>
    );

    if (forceVisible || typeof document === 'undefined') {
        return panel;
    }
    return createPortal(panel, document.body);
}

function DateField({
    label,
    display,
    active,
    error,
    onOpen,
}: {
    label: string;
    display: string;
    active: boolean;
    error: string | null;
    onOpen: () => void;
}) {
    const showError = Boolean(error);
    return (
        <div className={`min-w-0 ${showError ? 'has-error' : ''}`}>
            <p className="mb-1 text-[13px] font-semibold">{label}</p>
            <button
                type="button"
                className={`flex h-[38px] w-full items-center justify-between rounded-[6px] border bg-white px-3 text-left text-sm dark:bg-black ${
                    active ? 'border-[#4361ee]' : 'border-[#e0e6ed] dark:border-[#17263c]'
                }`}
                onClick={onOpen}
            >
                <span className={display === 'Select a date' ? 'text-[#888ea8]' : 'text-[#3b3f5c] dark:text-white-light'}>{display}</span>
                <IconCalendar className={`h-4 w-4 ${active ? 'text-[#4361ee]' : 'text-[#888ea8]'}`} />
            </button>
            {showError ? (
                <p className="mt-1 text-xs text-danger" role="alert">
                    {error}
                </p>
            ) : null}
        </div>
    );
}
