import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractPdfText } from '../lib/ratecon-pdf';
import { parseRateConfirmation } from '../lib/ratecon-parser';

test('extracts freight-bill text from a synthetic PDF', async () => {
    const bytes = simplePdf(['SYNTHETIC RATE CONFIRMATION', 'Freight Bill: FB-440218', 'Origin: Jacksonville, FL', 'Destination: Dallas, TX', 'Loaded Miles: 918', 'Linehaul: $2,286.00']);
    const text = await extractPdfText(bytes);
    assert.match(text, /FB-440218/);
    assert.match(text, /Jacksonville/);

    const parsed = parseRateConfirmation(text);
    assert.equal(parsed.loadNumber.value, 'FB-440218');
    assert.equal(parsed.originCity.value, 'Jacksonville');
    assert.equal(parsed.linehaulCents.value, 228600);
});

function simplePdf(lines: string[]): Uint8Array {
    const commands = ['BT', '/F1 12 Tf', '72 740 Td'];
    lines.forEach((line, index) => {
        if (index > 0) {
            commands.push('0 -18 Td');
        }
        commands.push(`(${escapePdfText(line)}) Tj`);
    });
    commands.push('ET');
    const stream = commands.join('\n');
    const objects = [
        '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
        '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
        '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
        `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream\nendobj\n`,
        '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
    ];

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (const object of objects) {
        offsets.push(Buffer.byteLength(pdf));
        pdf += object;
    }
    const xref = Buffer.byteLength(pdf);
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let index = 1; index <= objects.length; index += 1) {
        pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new Uint8Array(Buffer.from(pdf, 'latin1'));
}

function escapePdfText(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
