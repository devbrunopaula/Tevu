import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RateConfirmationForwardingCard } from '../components/users/account-settings/rate-confirmation-forwarding-card';
import {
    canSeeRateConfirmationForwarding,
    copyTextToClipboard,
    rateConfirmationForwardingEmailFromToken,
} from '../lib/account/rate-confirmation-forwarding';
import { formatInboundEmailAddress } from '../lib/mailgun/recipient';

const root = process.cwd();
const TENANT = '00000000-0000-4000-8000-0000000000a1';

test('role visibility matches inbound address RLS', () => {
    assert.equal(canSeeRateConfirmationForwarding('tenant_owner'), true);
    assert.equal(canSeeRateConfirmationForwarding('dispatcher'), true);
    assert.equal(canSeeRateConfirmationForwarding('platform_super_admin'), true);
    assert.equal(canSeeRateConfirmationForwarding('driver'), false);
    assert.equal(canSeeRateConfirmationForwarding('unassigned'), false);
});

test('forwarding email uses formatInboundEmailAddress', () => {
    const token = 'varius-u97w';
    assert.equal(rateConfirmationForwardingEmailFromToken(token), formatInboundEmailAddress(token));
    assert.equal(rateConfirmationForwardingEmailFromToken('  VARIUS-U97W  '), 'varius-u97w@in.tevu.app');
    assert.equal(rateConfirmationForwardingEmailFromToken(null), null);
    assert.equal(rateConfirmationForwardingEmailFromToken(''), null);
});

test('copyTextToClipboard returns false without a DOM', async () => {
    assert.equal(await copyTextToClipboard('demo@in.tevu.app'), false);
});

test('fetchRateConfirmationForwardingToken scopes by tenant_id', () => {
    const client = readFileSync(path.join(root, 'lib/account/rate-confirmation-forwarding-client.ts'), 'utf8');
    assert.match(client, /fetchRateConfirmationForwardingToken\(tenantId: string\)/);
    assert.match(client, /\.eq\('tenant_id', tenantId\)/);
    assert.match(client, /\.maybeSingle\(\)/);
});

test('rate confirmation forwarding card UI wiring', () => {
    const card = readFileSync(path.join(root, 'components/users/account-settings/rate-confirmation-forwarding-card.tsx'), 'utf8');
    const panel = readFileSync(path.join(root, 'components/users/account-settings/company-tab-panel.tsx'), 'utf8');
    const importPage = readFileSync(path.join(root, 'app/(defaults)/settings/import/page.tsx'), 'utf8');

    assert.match(card, /Rate Confirmation Email Forwarding/);
    assert.match(card, /Forward rate confirmation PDFs to this address/);
    assert.match(card, /Company Forwarding Email/);
    assert.match(card, /How it works/);
    assert.match(card, /creates the load as Booked/);
    assert.match(card, /TevuLoader/);
    assert.match(card, /min-h-\[44px\]/);
    assert.match(card, /btn btn-primary/);
    assert.match(card, /copyTextToClipboard/);
    assert.match(card, /Copied/);
    assert.match(card, /COPIED_FEEDBACK_MS = 2000/);
    assert.equal(card.includes('tenant_inbound'), false);
    assert.equal(card.includes('Mailgun'), false);
    assert.equal(card.includes('webhook'), false);
    assert.equal(card.includes('RLS'), false);
    assert.doesNotMatch(card, /Loading\.\.\./);

    assert.match(card, /fetchRateConfirmationForwardingToken\(tenantId\)/);
    assert.match(panel, /className="space-y-5" data-company-tab/);
    assert.doesNotMatch(panel, /RateConfirmationForwardingCard/);
    assert.match(panel, /data-company-open-slot/);
    assert.match(panel, /WeekPeriodDefinitionCard/);
    assert.match(panel, /grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2/);
    assert.match(importPage, /<RateConfirmationForwardingCard/);
    assert.match(importPage, /CsvPdfImportSettingsCard/);
});

test('company tab keeps week period half width and leaves the neighboring slot empty', () => {
    const panel = readFileSync(path.join(root, 'components/users/account-settings/company-tab-panel.tsx'), 'utf8');
    const equipmentIdx = panel.indexOf('Equipment Type');
    const saveIdx = panel.lastIndexOf('Save Changes');
    const formCloseIdx = panel.indexOf('</form>');
    const gridIdx = panel.indexOf('grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2');
    const slotIdx = panel.indexOf('data-company-open-slot');
    const weekIdx = panel.indexOf('<WeekPeriodDefinitionCard');

    assert.ok(equipmentIdx > 0, 'expected Equipment Type section');
    assert.ok(saveIdx > equipmentIdx, 'Save Changes should follow Equipment Type');
    assert.ok(formCloseIdx > saveIdx, 'form should close after Save Changes');
    assert.ok(gridIdx > formCloseIdx, 'week period grid should render after the company form');
    assert.ok(slotIdx > gridIdx && weekIdx > slotIdx, 'empty slot stays beside week period');
    assert.doesNotMatch(panel, /RateConfirmationForwardingCard/);
    assert.doesNotMatch(panel, /Team & Access|Notification Preferences/);
});

test('drivers render no forwarding card markup', () => {
    const html = renderToStaticMarkup(createElement(RateConfirmationForwardingCard, { tenantId: TENANT, role: 'driver' }));
    assert.equal(html, '');
});

test('eligible roles show loader until the address is fetched', () => {
    const html = renderToStaticMarkup(createElement(RateConfirmationForwardingCard, { tenantId: TENANT, role: 'tenant_owner' }));
    assert.match(html, /Loading forwarding address/);
    assert.doesNotMatch(html, /Loading\.\.\./);
});