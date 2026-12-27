import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iftaDieselTaxRate, isIftaSurchargeJurisdiction, isIftaTaxPausedJurisdiction } from '../lib/fuel/ifta-diesel-tax-rates';
import { stateMileageFromBreadcrumbs } from '../lib/ifta/gps-mileage';
import { buildSampleTruckRoute } from '../lib/ifta/sample-route';
import {
    buildSmartFuelPlan,
    effectiveNetPricePerGallon,
    gallonsBurned,
    orderedLegsFromMileage,
    reserveGallons,
} from '../lib/ifta/smart-ifta-helper';
import { splitMileageByState } from '../lib/ifta/state-mileage';
import { canAccessPath } from '../lib/auth/access';
import { openApiDocument } from '../lib/api/v1/openapi';

test('gallons burned divide miles by MPG and reserve uses tank percent', () => {
    assert.equal(gallonsBurned(65, 6.5), 10);
    assert.equal(reserveGallons(200, 15), 30);
});

test('KY and VA published rates include surcharges and Oregon is tax-paused', () => {
    assert.equal(iftaDieselTaxRate('KY'), 0.325);
    assert.equal(iftaDieselTaxRate('VA'), 0.479);
    assert.equal(iftaDieselTaxRate('OR'), 0);
    assert.equal(isIftaSurchargeJurisdiction('KY'), true);
    assert.equal(isIftaSurchargeJurisdiction('VA'), true);
    assert.equal(isIftaTaxPausedJurisdiction('OR'), true);
    assert.equal(effectiveNetPricePerGallon(3.619, 'KY'), 3.294);
    assert.equal(effectiveNetPricePerGallon(3.5, 'OR'), 3.5);
});

test('smart plan buys in the cheaper net-of-tax state and respects the reserve buffer', () => {
    const plan = buildSmartFuelPlan({
        legs: [
            { stateCode: 'TX', stateName: 'Texas', miles: 180 },
            { stateCode: 'LA', stateName: 'Louisiana', miles: 160 },
            { stateCode: 'MS', stateName: 'Mississippi', miles: 140 },
            { stateCode: 'KY', stateName: 'Kentucky', miles: 90 },
            { stateCode: 'VA', stateName: 'Virginia', miles: 80 },
        ],
        pumpPrices: { TX: 3.79, LA: 3.39, MS: 3.69, KY: 3.89, VA: 3.99 },
        mpg: 6.5,
        tankCapacityGal: 200,
        currentFuelGal: 40,
        reservePercent: 15,
    });
    assert.equal(plan.reserveGallons, 30);
    assert.ok(plan.states.find((row) => row.stateCode === 'KY')?.surcharge);
    assert.ok(plan.states.find((row) => row.stateCode === 'VA')?.surcharge);
    const laBuy = plan.recommendedPlan.find((row) => row.stateCode === 'LA');
    assert.ok(laBuy && laBuy.gallons > 0, 'buys in Louisiana where net price is lowest');
    assert.ok(plan.remainingFuelGal + 0.2 >= plan.reserveGallons || plan.feasible === false);
    assert.ok(plan.comparison.estimatedSavings > 0, 'smart plan beats even or naive fueling after reserve');
    const bought = plan.recommendedPlan.reduce((sum, row) => sum + row.gallons, 0);
    assert.ok(bought < 200, 'buys trip gallons rather than filling the tank');
    assert.equal(typeof plan.ifta.taxOwed, 'number');
    assert.equal(plan.ifta.netCreditOrDue, Math.round((plan.ifta.taxOwed - plan.ifta.taxPaidAtPump) * 100) / 100);
    const burned = plan.states.reduce((sum, row) => sum + row.gallonsBurned, 0);
    assert.ok(Math.abs(burned - plan.totalGallonsBurned) < 0.01);
});

test('sample Dallas to Atlanta route splits across southern states', () => {
    const route = buildSampleTruckRoute();
    const codes = route.stateMileage.map((row) => row.stateCode);
    assert.ok(codes.includes('TX'));
    assert.ok(codes.includes('GA'));
    assert.ok(route.totalMiles > 400);
    const fromGps = stateMileageFromBreadcrumbs(route.geometry.map(([lng, lat]) => ({ lat, lng })));
    assert.deepEqual(
        fromGps.map((row) => row.stateCode).sort(),
        splitMileageByState(route.geometry)
            .map((row) => row.stateCode)
            .sort(),
    );
    const legs = orderedLegsFromMileage(route.stateMileage, ['TX', 'LA', 'MS', 'AL', 'GA']);
    assert.equal(legs[0]?.stateCode, 'TX');
});

test('map helper page and live public endpoints are wired', () => {
    assert.equal(canAccessPath('driver', '/ifta/map-helper'), true);
    assert.equal(canAccessPath('unassigned', '/ifta/map-helper'), false);
    assert.ok(openApiDocument.paths['/ifta/smart-optimize']);
    assert.ok(openApiDocument.paths['/telematics/gps']);
});
