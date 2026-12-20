'use client';

import { AccountFormField } from '@/components/forms/account-form-field';
import { TevuLoader } from '@/components/elements/tevu-loader';
import {
    DEFAULT_WEEK_DEFINITION,
    WEEK_START_DAYS,
    describeWeekCutoffHelper,
    describeWeekPeriod,
    validateWeekDefinitionForm,
    type WeekDefinition,
    type WeekStartDay,
} from '@/lib/account/week-definition';
import { useEffect, useMemo, useState } from 'react';

type WeekPeriodDefinitionCardProps = {
    tenantId: string;
    initial: WeekDefinition;
    hydrated: boolean;
    panelClassName?: string;
};

const DAY_LABEL: Record<WeekStartDay, string> = {
    sunday: 'Sunday',
    monday: 'Monday',
    tuesday: 'Tuesday',
    wednesday: 'Wednesday',
    thursday: 'Thursday',
    friday: 'Friday',
    saturday: 'Saturday',
};

export function WeekPeriodDefinitionCard({ tenantId, initial, hydrated, panelClassName = 'panel h-full' }: WeekPeriodDefinitionCardProps) {
    const [weekStartDay, setWeekStartDay] = useState<WeekStartDay>(initial.weekStartDay);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [touched, setTouched] = useState(false);
    const [savedSnapshot, setSavedSnapshot] = useState(JSON.stringify(initial));

    useEffect(() => {
        if (!hydrated) {
            return;
        }
        setWeekStartDay(initial.weekStartDay);
        setSavedSnapshot(JSON.stringify(initial));
        setTouched(false);
        setSaveError('');
    }, [hydrated, initial]);

    const errors = useMemo(() => validateWeekDefinitionForm({ weekStartDay }), [weekStartDay]);
    const periodSummary = useMemo(() => describeWeekPeriod({ weekStartDay }), [weekStartDay]);
    const cutoffHelper = describeWeekCutoffHelper();

    if (!hydrated) {
        return (
            <div className={panelClassName} data-week-period-definition>
                <TevuLoader label="Loading week period settings" />
            </div>
        );
    }

    const save = async () => {
        setTouched(true);
        if (Object.keys(errors).length > 0) {
            return;
        }
        setSaving(true);
        setSaveError('');
        const response = await fetch('/api/onboarding/truck-setup', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                tenantId,
                weekStartDay,
            }),
        });
        setSaving(false);
        if (!response.ok) {
            const body = (await response.json().catch(() => null)) as { error?: string } | null;
            setSaveError(body?.error ?? 'Could not save week period settings.');
            return;
        }
        const next = { weekStartDay };
        setSavedSnapshot(JSON.stringify(next));
        setTouched(false);
    };

    const dirty = JSON.stringify({ weekStartDay }) !== savedSnapshot;

    return (
        <div className={`${panelClassName} flex flex-col`} data-week-period-definition>
            <h5 className="mb-1 text-lg font-semibold text-black dark:text-white-light">Week Period Definition</h5>
            <p className="mb-4 text-sm text-white-dark">Choose when your work week starts. Loads period filters and summary cards use these dates.</p>
            <div className="grid flex-1 gap-5">
                <AccountFormField id="week-start-day" label="Week Start Day" error={errors.weekStartDay} touched={touched} value={weekStartDay}>
                    <select id="week-start-day" className="form-select" value={weekStartDay} onChange={(e) => setWeekStartDay(e.target.value as WeekStartDay)}>
                        {WEEK_START_DAYS.map((day) => (
                            <option key={day} value={day}>
                                {DAY_LABEL[day]}
                            </option>
                        ))}
                    </select>
                </AccountFormField>
                <p className="text-sm text-white-dark">{cutoffHelper}</p>
                <p className="text-sm text-white-dark">{periodSummary}</p>
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
                <button
                    type="button"
                    className="btn btn-primary w-full sm:w-auto"
                    disabled={saving || !dirty}
                    onClick={() => void save()}
                >
                    {saving ? 'Saving…' : 'Save'}
                </button>
            </div>
            {saveError ? <p className="mt-2 text-sm text-danger">{saveError}</p> : null}
        </div>
    );
}

export function weekDefinitionFromSetup(setup: { weekStartDay?: WeekStartDay } | null | undefined): WeekDefinition {
    return {
        weekStartDay: setup?.weekStartDay ?? DEFAULT_WEEK_DEFINITION.weekStartDay,
    };
}