import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { LOVES_RECEIPT_TEXT, LOVES_RECEIPT_WITHOUT_TICKET_TEXT, PILOT_FLYING_J_RECEIPT_TEXT, TA_PETRO_RECEIPT_TEXT } from '../lib/fuel/receipt-fixtures';
import { parseFuelReceipt } from '../lib/fuel/receipt-parser';
import { buildFuelReceiptPath, createFuelReceiptSignedUrl, isFuelReceiptStoragePath } from '../lib/fuel/receipt-storage';
import { isTenantStoragePath, SIGNED_URL_TTL_SECONDS } from '../lib/loads/files';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('parses a TA / Petro diesel and DEF receipt into two lines', () => {
    const parsed = parseFuelReceipt(TA_PETRO_RECEIPT_TEXT);
    assert.ok(parsed);
    assert.equal(parsed.vendor, 'TA Truck Stop');
    assert.equal(parsed.purchasedAt, '2026-12-16T12:00:00.000Z');
    assert.equal(parsed.jurisdiction, 'TX');
    assert.equal(parsed.stationCity, 'Amarillo');
    assert.equal(parsed.stationAddress, '7000 E. Interstate 40');
    assert.equal(parsed.receiptNumber, '99075609');
    assert.equal(parsed.invoiceNumber, '74216');
    assert.equal(parsed.authCode, '753418');
    assert.equal(parsed.paymentMethod, 'COMDATA');
    assert.equal(parsed.vehicleExternalId, '581906');
    assert.equal(parsed.odometer, null);
    assert.equal(parsed.lines.length, 2);

    const diesel = parsed.lines[0];
    const def = parsed.lines[1];
    assert.ok(diesel && def);
    assert.equal(diesel.fuelType, 'diesel');
    assert.equal(diesel.gallons.toFixed(3), '91.657');
    assert.equal(diesel.pumpPricePerGallon?.toFixed(3), '4.499');
    assert.equal(diesel.totalCents, 41236);
    assert.equal(diesel.carrierDiscountPricePerGallon, null);
    assert.equal(diesel.discountCents, null);
    assert.equal(def.fuelType, 'def');
    assert.equal(def.gallons.toFixed(3), '11.151');
    assert.equal(def.pumpPricePerGallon?.toFixed(3), '4.899');
    assert.equal(def.totalCents, 5463);
    assert.equal(def.carrierDiscountPricePerGallon, null);
});

test('parses a Pilot receipt from the product price, ignores $0.000, and drops a masked vehicle id', () => {
    const parsed = parseFuelReceipt(PILOT_FLYING_J_RECEIPT_TEXT);
    assert.ok(parsed);
    assert.equal(parsed.vendor, 'Pilot Flying J');
    assert.match(PILOT_FLYING_J_RECEIPT_TEXT, /Pilot Flying J/);
    assert.equal(parsed.purchasedAt, '2026-12-08T12:00:00.000Z');
    assert.equal(parsed.jurisdiction, 'TX');
    assert.equal(parsed.stationCity, 'Orange');
    assert.equal(parsed.stationAddress, '7112 I-10 W');
    assert.equal(parsed.receiptNumber, '99049246');
    assert.equal(parsed.invoiceNumber, null);
    assert.equal(parsed.authCode, '716070');
    assert.equal(parsed.paymentMethod, 'COMDA');
    assert.equal(parsed.vehicleExternalId, null);
    assert.equal(parsed.lines.length, 1);
    const diesel = parsed.lines[0];
    assert.ok(diesel);
    assert.equal(diesel.fuelType, 'diesel');
    assert.equal(diesel.gallons.toFixed(3), '51.463');
    assert.equal(diesel.pumpPricePerGallon?.toFixed(3), '5.139');
    assert.notEqual(diesel.pumpPricePerGallon, 0);
    assert.equal(diesel.totalCents, 26447);
    assert.equal(diesel.carrierDiscountPricePerGallon, null);
});

test("parses a Love's receipt from ticket, TRKDS, and TCH Fleet text", () => {
    const parsed = parseFuelReceipt(LOVES_RECEIPT_TEXT);
    assert.ok(parsed);
    assert.equal(parsed.vendor, "Love's");
    assert.equal(parsed.purchasedAt, '2026-10-24T12:00:00.000Z');
    assert.equal(parsed.jurisdiction, 'SC');
    assert.equal(parsed.stationCity, 'Orangeburg');
    assert.equal(parsed.stationAddress, '3205 Five Chop Rd.');
    assert.equal(parsed.receiptNumber, '99740573');
    assert.equal(parsed.invoiceNumber, '89133');
    assert.equal(parsed.authCode, '327183');
    assert.equal(parsed.paymentMethod, 'TCH Fleet');
    assert.equal(parsed.vehicleExternalId, '581906');
    assert.equal(parsed.lines.length, 1);
    const diesel = parsed.lines[0];
    assert.ok(diesel);
    assert.equal(diesel.fuelType, 'diesel');
    assert.equal(diesel.gallons.toFixed(3), '18.356');
    assert.equal(diesel.pumpPricePerGallon?.toFixed(3), '5.649');
    assert.equal(diesel.totalCents, 10369);
    assert.equal(diesel.carrierDiscountPricePerGallon, null);
    assert.equal(diesel.discountCents, null);
});

test('a Love\'s receipt without a ticket number keeps the auth code and drops the receipt number', () => {
    const parsed = parseFuelReceipt(LOVES_RECEIPT_WITHOUT_TICKET_TEXT);
    assert.ok(parsed);
    assert.equal(parsed.receiptNumber, null);
    assert.equal(parsed.authCode, '327183');
    assert.equal(parsed.lines[0]?.fuelType, 'diesel');
});

test('fuel receipt storage paths are tenant scoped and reads are signed', async () => {
    const tenant = '00000000-0000-4000-8000-0000000000b1';
    const other = '00000000-0000-4000-8000-0000000000b2';
    const storagePath = buildFuelReceiptPath(tenant, '2457029963.pdf', '00000000-0000-4000-8000-0000000000c1');
    assert.equal(storagePath.startsWith(`${tenant}/fuel-receipts/`), true);
    assert.equal(isTenantStoragePath(tenant, storagePath), true);
    assert.equal(isFuelReceiptStoragePath(tenant, storagePath), true);
    assert.equal(isFuelReceiptStoragePath(other, storagePath), false);
    assert.equal(isFuelReceiptStoragePath(tenant, `${tenant}/rate-confirmations/file.pdf`), false);

    let publicCalls = 0;
    let ttl = 0;
    const client = {
        storage: {
            from(bucket: string) {
                assert.equal(bucket, 'fuel-receipts');
                return {
                    async createSignedUrl(objectPath: string, seconds: number) {
                        assert.equal(objectPath, storagePath);
                        ttl = seconds;
                        return { data: { signedUrl: 'https://example.test/signed' }, error: null };
                    },
                    getPublicUrl() {
                        publicCalls += 1;
                        return { data: { publicUrl: 'https://example.test/public' } };
                    },
                };
            },
        },
    };

    const url = await createFuelReceiptSignedUrl(client as never, tenant, storagePath);
    assert.equal(url, 'https://example.test/signed');
    assert.equal(ttl, SIGNED_URL_TTL_SECONDS);
    assert.equal(await createFuelReceiptSignedUrl(client as never, other, storagePath), null);
    assert.equal(publicCalls, 0);

    const storageSource = read('lib/fuel/receipt-storage.ts');
    const ingestSource = read('lib/mailgun/fuel-ingest.ts');
    assert.match(storageSource, /createSignedUrl/);
    assert.doesNotMatch(storageSource, /getPublicUrl/);
    assert.doesNotMatch(ingestSource, /getPublicUrl/);
    assert.doesNotMatch(`${storageSource}\n${ingestSource}\n${read('lib/fuel/receipt-parser.ts')}`, /Landstar/i);
});

test('fuel receipt migration keeps the bucket private and adds auth-code dedupe', () => {
    const sql = read('supabase/migrations/20270204120000_fuel_receipt_storage_and_auth_dedup.sql');
    assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS fuel_purchases_tenant_auth_purchased_dedup_idx/);
    assert.match(sql, /tenant_id, auth_code, purchased_at, fuel_type/);
    assert.match(sql, /WHERE receipt_number IS NULL AND auth_code IS NOT NULL/);
    assert.match(sql, /'fuel-receipts'/);
    assert.match(sql, /false/);
    assert.match(sql, /image\/jpeg/);
    assert.match(sql, /image\/png/);
    assert.match(sql, /image\/webp/);
    assert.match(sql, /application\/pdf/);
    assert.doesNotMatch(sql, /SET public = true|public = true/i);
    assert.doesNotMatch(sql, /Landstar/i);
});
