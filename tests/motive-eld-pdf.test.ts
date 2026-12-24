import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { extractPdfText } from '../lib/ratecon-pdf';
import { matchMotiveStopsToLoads, parseMotiveEldText, SYNTHETIC_MOTIVE_ELD_TEXT } from '../lib/ifta/motive-eld-pdf';

test('parses synthetic Motive 9-column ELD text without driver PII', () => {
    const parsed = parseMotiveEldText(SYNTHETIC_MOTIVE_ELD_TEXT);
    assert.equal(parsed.days.length, 2);
    assert.equal(parsed.days[0]?.header.logDate, '12/20/2026');
    assert.equal(parsed.days[0]?.header.startOdometer, 120450);
    assert.equal(parsed.days[0]?.header.endOdometer, 120862);
    assert.equal(parsed.days[0]?.header.distanceMiles, 412);
    assert.equal(parsed.days[0]?.header.shippingDocs, 'TVU-1042');
    assert.ok((parsed.days[0]?.hourlyLocations.length ?? 0) >= 2);
    assert.equal(parsed.fuelStops.length, 3);
    assert.equal(parsed.fuelStops[0]?.city, 'Dallas');
    assert.equal(parsed.fuelStops[0]?.state, 'TX');
    assert.equal(parsed.fuelStops[1]?.city, 'Shreveport');
    assert.equal(parsed.startOdometer, 120450);
    assert.equal(parsed.endOdometer, 121250);
    assert.ok((parsed.totalDistanceMiles ?? 0) >= 800);
});

test('matches fuel stops to loads by shipping docs then city/state', () => {
    const parsed = parseMotiveEldText(SYNTHETIC_MOTIVE_ELD_TEXT);
    const matches = matchMotiveStopsToLoads(parsed, [
        {
            loadId: 'load-1',
            loadNumber: 'TVU-1042',
            originCity: 'Dallas',
            originState: 'TX',
            destinationCity: 'Atlanta',
            destinationState: 'GA',
            pickupDate: '2026-12-20',
            deliveryDate: '2026-12-22',
        },
    ]);
    assert.equal(matches[0]?.matchedLoadNumber, 'TVU-1042');
    assert.equal(matches[0]?.matchReason, 'shipping_docs');
    const unmatched = matchMotiveStopsToLoads(parsed, [
        {
            loadId: 'load-empty',
            loadNumber: null,
            originCity: 'Miami',
            originState: 'FL',
            destinationCity: 'Tampa',
            destinationState: 'FL',
            pickupDate: '2026-01-01',
            deliveryDate: '2026-01-02',
        },
    ]);
    assert.equal(unmatched[0]?.matchedLoadId, null);
});

test('extracts the synthetic Motive fixture from a generated PDF', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([612, 792]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const lines = SYNTHETIC_MOTIVE_ELD_TEXT.split('\n');
    lines.forEach((line, index) => {
        page.drawText(line.slice(0, 110), { x: 24, y: 760 - index * 12, size: 8, font });
    });
    const bytes = await pdf.save();
    const text = await extractPdfText(bytes);
    const parsed = parseMotiveEldText(text);
    assert.ok(parsed.days.length >= 1);
    assert.ok(parsed.fuelStops.length >= 1);
    assert.match(text, /Shipping Docs/);
});
