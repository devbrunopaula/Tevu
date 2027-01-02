import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    BANNED_ONBOARDING_UI_STRINGS,
    EQUIPMENT_CHIP_TYPES,
    equipmentChipFromStored,
    equipmentTypeForSave,
    shouldShowFirstVisitSetupModal,
    validateCompanyStep,
    validateTruckStep,
} from '../lib/onboarding/truck-share';
import { buildTruckSetupPatch, validateTruckSetupCompleteBody } from '../lib/onboarding/truck-setup-patch';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

const emptySetup = {
    companyAddress: null,
    city: null,
    baseState: null,
    zipCode: null,
    companyPhone: null,
    companyEmail: null,
    logoPath: null,
    mcNumber: null,
    usdotNumber: null,
    truckUnitNumber: null,
    trailerMode: 'company_pool' as const,
    trailerNumber: null,
    equipmentType: null,
    revenueSharePercent: null,
    setupCompletedAt: null,
    dismissedNudgeAt: null,
};

test('first-visit modal gating uses incomplete and not dismissed only', () => {
    assert.equal(shouldShowFirstVisitSetupModal(emptySetup), true);
    assert.equal(shouldShowFirstVisitSetupModal({ ...emptySetup, setupCompletedAt: '2026-01-01' }), false);
    assert.equal(shouldShowFirstVisitSetupModal({ ...emptySetup, dismissedNudgeAt: '2026-01-01' }), false);
});

test('equipment chips include six options with Other custom text', () => {
    assert.deepEqual([...EQUIPMENT_CHIP_TYPES], ['Dry Van', 'Flatbed', 'Step Deck', 'Reefer', 'RGN', 'Other']);
    assert.equal(equipmentTypeForSave('Other', 'Conestoga'), 'Conestoga');
    assert.deepEqual(equipmentChipFromStored('Tanker'), { chip: 'Other', customOther: 'Tanker' });
    assert.deepEqual(equipmentChipFromStored('Reefer'), { chip: 'Reefer', customOther: '' });
});

test('company and truck step validation', () => {
    const companyErrors = validateCompanyStep({ companyAddress: '', city: 'Dallas', baseState: 'Texas', zipCode: '75001' });
    assert.equal(companyErrors.companyAddress, 'Enter your company address.');
    const truckErrors = validateTruckStep({
        truckUnitNumber: '',
        revenueSharePercent: '150',
        equipmentChip: 'Other',
        customEquipment: '',
        trailerMode: 'own',
        trailerNumber: '',
    });
    assert.equal(truckErrors.truckUnitNumber, 'Enter your truck or unit number.');
    assert.equal(truckErrors.revenueSharePercent, 'Enter a revenue share between 0 and 100.');
    assert.equal(truckErrors.equipmentType, 'Choose an equipment type.');
    assert.equal(truckErrors.trailerNumber, 'Enter your trailer number.');
});

test('API patch maps trailer mode and custom equipment', () => {
    const pool = buildTruckSetupPatch({
        trailerMode: 'company_pool',
        trailerNumber: 'T-9',
        equipmentChip: 'Dry Van',
        revenueSharePercent: 70,
    });
    assert.equal(pool.error, null);
    assert.equal(pool.patch.trailer_mode, 'company_pool');
    assert.equal(pool.patch.trailer_number, null);
    assert.equal(pool.patch.equipment_type, 'Dry Van');

    const own = buildTruckSetupPatch({
        trailerMode: 'own',
        trailerNumber: 'T-12',
        equipmentChip: 'Other',
        customEquipment: 'Hotshot',
    });
    assert.equal(own.error, null);
    assert.equal(own.patch.equipment_type, 'Hotshot');
    assert.equal(own.patch.trailer_number, 'T-12');

    const badShare = buildTruckSetupPatch({ revenueSharePercent: 101 });
    assert.equal(badShare.error, 'Enter a revenue share between 0 and 100.');
});

test('complete setup requires truck step fields', () => {
    assert.equal(validateTruckSetupCompleteBody({ complete: true, equipmentChip: 'Dry Van', revenueSharePercent: 65, truckUnitNumber: '101' }), null);
    assert.equal(
        validateTruckSetupCompleteBody({ complete: true }),
        'Finish truck and share details before completing setup.',
    );
});

test('first-visit setup UI wiring and banned jargon', () => {
    const modal = read('components/dashboard/first-visit-setup-modal.tsx');
    const host = read('components/dashboard/dashboard-first-visit-setup.tsx');
    const page = read('app/(defaults)/page.tsx');
    const migration = read('supabase/migrations/20261229120000_tenant_truck_setup_company_fields.sql');

    assert.match(modal, /Welcome to Tevu — Quick Setup/);
    assert.match(modal, /@headlessui\/react/);
    assert.match(modal, /DialogPanel/);
    assert.match(modal, /flex min-h-screen items-center justify-center px-4/);
    assert.match(modal, /bg-\[black\]\/60/);
    assert.match(modal, /max-w-\[600px\]/);
    assert.match(modal, /STEPS = \['Company', 'Truck & Share', 'Device & Alerts'\]/);
    assert.match(modal, /\{number\}\. \{label\}/);
    assert.match(modal, /grid-cols-3 gap-2 sm:grid-cols-6/);
    assert.match(modal, /Company \/ Pool Trailer/);
    assert.match(modal, /Enable Face ID/);
    assert.match(modal, /beginNotificationPermissionRequest/);
    assert.match(modal, /IosHomeScreenNotificationsCard/);
    assert.match(modal, /Skip for now/);
    assert.match(modal, /Finish Setup/);
    assert.match(modal, /SetupWizardStepSaving/);
    assert.match(modal, /← Back/);
    assert.match(modal, /useSetupWizardStepUrl/);
    assert.match(host, /shouldShowFirstVisitSetupModal/);
    assert.doesNotMatch(page, /DashboardTruckShareNudge/);
    assert.match(page, /DashboardFirstVisitSetup/);
    assert.match(migration, /company_address text/);
    assert.match(migration, /trailer_mode text DEFAULT 'company_pool'/);
    assert.doesNotMatch(modal, /static=\{pending\}/);
    assert.match(modal, /label="State"/);
    assert.match(modal, /btn-outline-primary btn-sm sm:hidden/);

    const modalWithoutCodeIds = modal.replace(/tenantId/g, '');
    for (const banned of BANNED_ONBOARDING_UI_STRINGS) {
        assert.doesNotMatch(modalWithoutCodeIds, new RegExp(banned, 'i'));
    }
});