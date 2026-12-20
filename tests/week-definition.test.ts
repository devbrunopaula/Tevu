import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { buildTruckSetupPatch } from '../lib/onboarding/truck-setup-patch';
import {
    DEFAULT_WEEK_DEFINITION,
    describeWeekPeriod,
    normalizeWeekCutoffTimeInput,
    validateWeekCutoffTime,
    validateWeekDefinitionForm,
    validateWeekStartDay,
    weekDefinitionFromRow,
} from '../lib/account/week-definition';
import { loadsInPeriod, periodRange, type DispatchLoad } from '../lib/loads/dispatch';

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

test('week definition validation and migration columns', () => {
    const migration = readFileSync(path.join(process.cwd(), 'supabase/migrations/20261231150000_tenant_week_definition.sql'), 'utf8');
    assert.match(migration, /week_start_day/);
    assert.match(migration, /week_cutoff_time/);
    assert.match(migration, /tenant_truck_setup_week_start_day_check/);
    assert.equal(validateWeekStartDay('monday'), null);
    assert.equal(validateWeekCutoffTime('23:59'), null);
    assert.match(validateWeekCutoffTime('99:00') ?? '', /valid time/);
    assert.equal(normalizeWeekCutoffTimeInput('23:59:00'), '23:59');
    assert.deepEqual(weekDefinitionFromRow({ week_start_day: 'wednesday', week_cutoff_time: '17:30' }), {
        weekStartDay: 'wednesday',
        weekCutoffTime: '17:30',
    });
    assert.match(describeWeekPeriod({ weekStartDay: 'wednesday', weekCutoffTime: '23:59' }), /Wednesday.*Tuesday/);
});

test('buildTruckSetupPatch persists week settings', () => {
    const patch = buildTruckSetupPatch({ weekStartDay: 'sunday', weekCutoffTime: '18:00' });
    assert.equal(patch.error, null);
    assert.equal(patch.patch.week_start_day, 'sunday');
    assert.equal(patch.patch.week_cutoff_time, '18:00');
    const bad = buildTruckSetupPatch({ weekStartDay: 'Funday', weekCutoffTime: '23:59' });
    assert.ok(bad.error);
});

test('validateWeekDefinitionForm mirrors company settings validation', () => {
    assert.deepEqual(validateWeekDefinitionForm({ weekStartDay: 'monday', weekCutoffTime: '23:59' }), {});
    assert.ok(validateWeekDefinitionForm({ weekStartDay: '', weekCutoffTime: 'bad' }).weekStartDay);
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

test('loadsInPeriod respects week boundaries and cutoff time', () => {
    const mondayWeek = { ...DEFAULT_WEEK_DEFINITION, weekStartDay: 'monday' as const };
    const rows = [load('in', '2026-12-16'), load('out', '2026-12-10'), load('edge', '2026-12-20')];
    const weekIds = loadsInPeriod(rows, 'week', NOW, mondayWeek).map((item) => item.id);
    assert.deepEqual(weekIds, ['in', 'edge']);

    const tightCutoff = { weekStartDay: 'monday' as const, weekCutoffTime: '08:00' };
    const timed = [
        load('before', '2026-12-20', '2026-12-20T07:30:00'),
        load('after', '2026-12-20', '2026-12-20T08:30:00'),
    ];
    const included = loadsInPeriod(timed, 'week', NOW, tightCutoff).map((item) => item.id);
    assert.deepEqual(included, ['before']);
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