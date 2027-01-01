import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { buildTruckSetupPatch } from '../lib/onboarding/truck-setup-patch';

const root = process.cwd();

test('re-saving company step produces patch only — no duplicate insert fields', () => {
    const first = buildTruckSetupPatch({
        companyAddress: '200 Market St',
        city: 'Houston',
        baseState: 'Texas',
        zipCode: '77002',
    });
    const updated = buildTruckSetupPatch({
        companyAddress: '201 Market St',
        city: 'Houston',
        baseState: 'Texas',
        zipCode: '77002',
    });
    assert.equal(first.error, null);
    assert.equal(updated.error, null);
    assert.equal(updated.patch.company_address, '201 Market St');
    assert.deepEqual(Object.keys(first.patch).sort(), Object.keys(updated.patch).sort());
});

test('step 2 fields remain in wizard state when navigating back (source contract)', () => {
    const modal = readFileSync(path.join(root, 'components/dashboard/first-visit-setup-modal.tsx'), 'utf8');
    assert.match(modal, /goStep3[\s\S]*companyFields\(\), \.\.\.truckFields\(\)/);
    assert.match(modal, /goBack[\s\S]*navigateToStep/);
    assert.doesNotMatch(modal, /goBack[\s\S]*setTruckUnitNumber\(''\)/);
    assert.match(modal, /useState\(initialSetup\.truckUnitNumber/);
});