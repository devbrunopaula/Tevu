import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { buildTruckSetupPatch } from '../lib/onboarding/truck-setup-patch';
import {
    DEFAULT_WEEK_DEFINITION,
    describeWeekPeriod,
    validateWeekDefinitionForm,
    validateWeekStartDay,
    weekDefinitionFromRow,
    weekEndDayLabel,
    weekEndSliderIndex,
    weekStartDayToSliderIndex,
    sliderIndexToWeekStartDay,
    WEEK_SLIDER_MARKS,
} from '../lib/account/week-definition';
import { containingWorkWeek, loadsInPeriod, periodRange, type DispatchLoad } from '../lib/loads/dispatch';

const NOW = new Date(2026, 11, 18, 9, 0, 0);

function load(id: string, deliveryDate: string, deliveryAt?: string | null): DispatchLoad {
    return {
        id,
        loadNumber: id,
        status: 'delivered',
        agentCode: null,
        driverName: null,
        dispatchStatus: 'not_sent',
        originCity: null,
        originState: null,
        destinationCity: null,
        destinationState: null,
        pickupDate: null,
        deliveryDate,
        pickupAt: null,
        deliveryAt: deliveryAt ?? null,
        loadedMiles: null,
        linehaulCents: null,
        fscCents: null,
        accessorialsCents: null,
        bcoSharePercent: null,
        bcoGrossCents: null,
        rpm: null,
        brokerOrAgent: null,
        stopCount: null,
        stops: [],
        hasPod: false,
        rateConfirmationId: null,
        documents: [],
        createdAt: null,
        updatedAt: null,
    };
}

test('week definition validation and migrations', () => {
    const addMigration = readFileSync(path.join(process.cwd(), 'supabase/migrations/20261231150000_tenant_week_definition.sql'), 'utf8');
    const dropMigration = readFileSync(path.join(process.cwd(), 'supabase/migrations/20261231160000_drop_tenant_week_cutoff_time.sql'), 'utf8');
    assert.match(addMigration, /week_start_day/);
    assert.match(addMigration, /tenant_truck_setup_week_start_day_check/);
    assert.match(dropMigration, /DROP COLUMN IF EXISTS week_cutoff_time/);
    assert.match(dropMigration, /tenant_truck_setup_week_cutoff_time_check/);
    assert.equal(validateWeekStartDay('monday'), null);
    assert.deepEqual(weekDefinitionFromRow({ week_start_day: 'wednesday' }), {
        weekStartDay: 'wednesday',
    });
    assert.equal(
        describeWeekPeriod({ weekStartDay: 'wednesday' }),
        'Week runs Wednesday 12 AM through Tuesday 11:59 AM',
    );
    assert.equal(describeWeekPeriod({ weekStartDay: 'monday' }), 'Week runs Monday 12 AM through Sunday 11:59 AM');
    assert.equal(describeWeekPeriod({ weekStartDay: 'sunday' }), 'Week runs Sunday 12 AM through Saturday 11:59 AM');
});

test('week end day labels for fixed noon cutoff', () => {
    assert.equal(weekEndDayLabel('wednesday'), 'Tuesday');
    assert.equal(weekEndDayLabel('monday'), 'Sunday');
    assert.equal(weekEndDayLabel('sunday'), 'Saturday');
});

test('week slider index maps Monday-first stops and wraparound end marker', () => {
    assert.equal(WEEK_SLIDER_MARKS.length, 7);
    assert.deepEqual(
        WEEK_SLIDER_MARKS.map((mark) => mark.label),
        ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    );
    assert.equal(weekStartDayToSliderIndex('monday'), 0);
    assert.equal(weekStartDayToSliderIndex('sunday'), 6);
    assert.equal(sliderIndexToWeekStartDay(0), 'monday');
    assert.equal(sliderIndexToWeekStartDay(6), 'sunday');
    assert.equal(sliderIndexToWeekStartDay(-1), null);
    assert.equal(weekEndSliderIndex(0), 6);
    assert.equal(weekEndSliderIndex(2), 1);
    assert.equal(weekEndSliderIndex(6), 5);
    assert.equal(weekEndDayLabel(sliderIndexToWeekStartDay(0)!), 'Sunday');
    assert.equal(weekEndDayLabel(sliderIndexToWeekStartDay(2)!), 'Tuesday');
});

test('buildTruckSetupPatch persists week start day only', () => {
    const patch = buildTruckSetupPatch({ weekStartDay: 'sunday' });
    assert.equal(patch.error, null);
    assert.equal(patch.patch.week_start_day, 'sunday');
    assert.equal('week_cutoff_time' in patch.patch, false);
    const bad = buildTruckSetupPatch({ weekStartDay: 'Funday' });
    assert.ok(bad.error);
});

test('validateWeekDefinitionForm mirrors company settings validation', () => {
    assert.deepEqual(validateWeekDefinitionForm({ weekStartDay: 'monday' }), {});
    assert.ok(validateWeekDefinitionForm({ weekStartDay: '' }).weekStartDay);
});

test('period ranges honor custom week start day and last week/month', () => {
    const mondayWeek = { ...DEFAULT_WEEK_DEFINITION, weekStartDay: 'monday' as const };
    const sundayWeek = { ...DEFAULT_WEEK_DEFINITION, weekStartDay: 'sunday' as const };
    const wednesdayWeek = { ...DEFAULT_WEEK_DEFINITION, weekStartDay: 'wednesday' as const };

    assert.deepEqual(periodRange('week', NOW, mondayWeek), { start: '2026-12-14', end: '2026-12-20' });
    assert.deepEqual(periodRange('week', NOW, sundayWeek), { start: '2026-12-13', end: '2026-12-19' });
    assert.deepEqual(periodRange('week', NOW, wednesdayWeek), { start: '2026-12-16', end: '2026-12-22' });
    assert.deepEqual(periodRange('last_week', NOW, mondayWeek), { start: '2026-12-07', end: '2026-12-13' });
    assert.deepEqual(periodRange('last_month', NOW, mondayWeek), { start: '2026-11-01', end: '2026-11-30' });
});

test('containingWorkWeek ends at 11:59:59.999 AM before the next week start', () => {
    const wednesdayWeek = { weekStartDay: 'wednesday' as const };
    const { end: wedEnd } = containingWorkWeek(NOW, wednesdayWeek);
    assert.equal(wedEnd.getFullYear(), 2026);
    assert.equal(wedEnd.getMonth(), 11);
    assert.equal(wedEnd.getDate(), 22);
    assert.equal(wedEnd.getHours(), 11);
    assert.equal(wedEnd.getMinutes(), 59);
    assert.equal(wedEnd.getSeconds(), 59);

    const mondayWeek = { weekStartDay: 'monday' as const };
    const { end: monEnd } = containingWorkWeek(NOW, mondayWeek);
    assert.equal(monEnd.getDate(), 20);

    const sundayWeek = { weekStartDay: 'sunday' as const };
    const { end: sunEnd } = containingWorkWeek(NOW, sundayWeek);
    assert.equal(sunEnd.getDate(), 19);
});

test('loadsInPeriod respects week boundaries with fixed 11:59 AM cutoff', () => {
    const mondayWeek = { ...DEFAULT_WEEK_DEFINITION, weekStartDay: 'monday' as const };
    const rows = [load('in', '2026-12-16'), load('out', '2026-12-10'), load('edge', '2026-12-20', '2026-12-20T08:00:00')];
    const weekIds = loadsInPeriod(rows, 'week', NOW, mondayWeek).map((item) => item.id);
    assert.deepEqual(weekIds, ['in', 'edge']);

    const timed = [
        load('before-cutoff', '2026-12-20', '2026-12-20T11:00:00'),
        load('after-cutoff', '2026-12-20', '2026-12-20T12:00:00'),
    ];
    const included = loadsInPeriod(timed, 'week', NOW, mondayWeek).map((item) => item.id);
    assert.deepEqual(included, ['before-cutoff']);
});

test('week period definition card uses responsive slider and mobile dropdown', () => {
    const card = readFileSync(path.join(process.cwd(), 'components/users/account-settings/week-period-definition-card.tsx'), 'utf8');
    const slider = readFileSync(path.join(process.cwd(), 'components/users/account-settings/week-period-slider-desktop.tsx'), 'utf8');
    assert.match(card, /hidden md:block/);
    assert.match(card, /block md:hidden/);
    assert.match(card, /week-period-slider-desktop/);
    assert.match(card, /form-select/);
    assert.match(card, /describeWeekPeriod/);
    assert.match(card, /method: 'PATCH'/);
    assert.match(card, /\/api\/onboarding\/truck-setup/);
    assert.match(slider, /@mantine\/core\/styles\.layer\.css/);
    assert.match(slider, /<MantineProvider/);
    assert.match(slider, /<Slider/);
    assert.match(slider, /restrictToMarks/);
    assert.match(slider, /min=\{0\}/);
    assert.match(slider, /max=\{6\}/);
    assert.match(slider, /#4361ee/);
    assert.match(slider, /#e2a03f/);
});

test('company tab uses two separate panel cards in a grid', () => {
    const panel = readFileSync(path.join(process.cwd(), 'components/users/account-settings/company-tab-panel.tsx'), 'utf8');
    assert.match(panel, /grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2/);
    assert.match(panel, /<RateConfirmationForwardingCard/);
    assert.match(panel, /<WeekPeriodDefinitionCard/);
    assert.doesNotMatch(panel, /RateConfirmationForwardingCard[^/]*embedded/);
    const gridIdx = panel.indexOf('grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2');
    const forwardingIdx = panel.indexOf('<RateConfirmationForwardingCard');
    const weekIdx = panel.indexOf('<WeekPeriodDefinitionCard');
    assert.ok(gridIdx > 0 && forwardingIdx > gridIdx && weekIdx > gridIdx);
});