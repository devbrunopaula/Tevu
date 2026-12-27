import { PDFDocument, StandardFonts, type PDFPage, type RGB, rgb } from 'pdf-lib';
import { companyInitials } from '@/lib/account/company-settings';
import { cents } from '@/lib/settlements/calc';
import { formatPayPlanRate } from '@/lib/settlements/pdf-plan';
import { PDF_COLORS, type SettlementPdfInput } from '@/lib/settlements/pdf-types';
import {
    DEDUCTION_CATEGORY_LABELS,
    DRIVER_TYPE_LABELS,
    SETTLEMENT_STATUS_LABELS,
    type SettlementItemRecord,
} from '@/lib/settlements/types';
import { itemYtdKey, periodTotalsFromItems } from '@/lib/settlements/ytd';

const LETTER_WIDTH = 612;
const LETTER_HEIGHT = 792;
const MARGIN = 39.6;
const CONTENT_WIDTH = LETTER_WIDTH - MARGIN * 2;
const FOOTER_RESERVED = 28;

function hex(hexColor: string): RGB {
    const raw = hexColor.replace('#', '');
    return rgb(parseInt(raw.slice(0, 2), 16) / 255, parseInt(raw.slice(2, 4), 16) / 255, parseInt(raw.slice(4, 6), 16) / 255);
}

function formatUsd(amountCents: number): string {
    const negative = amountCents < 0;
    const absolute = Math.abs(amountCents);
    const text = (absolute / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${negative ? '-' : ''}$${text}`;
}

function formatDisplayDate(iso: string | null | undefined): string {
    if (!iso) {
        return '—';
    }
    const stamp = iso.slice(0, 10);
    const [year, month, day] = stamp.split('-').map((part) => Number(part));
    if (!year || !month || !day) {
        return stamp;
    }
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

type Fonts = {
    regular: Awaited<ReturnType<PDFDocument['embedFont']>>;
    bold: Awaited<ReturnType<PDFDocument['embedFont']>>;
};

type PdfCtx = {
    doc: PDFDocument;
    page: PDFPage;
    fonts: Fonts;
    y: number;
};

function newPage(ctx: PdfCtx): void {
    ctx.page = ctx.doc.addPage([LETTER_WIDTH, LETTER_HEIGHT]);
    ctx.y = LETTER_HEIGHT - MARGIN;
}

function ensureSpace(ctx: PdfCtx, height: number): void {
    if (ctx.y - height < MARGIN + FOOTER_RESERVED) {
        newPage(ctx);
    }
}

function drawText(ctx: PdfCtx, text: string, x: number, y: number, size: number, font: Fonts['regular'], color: RGB, maxWidth?: number) {
    const clipped = maxWidth ? shrinkToWidth(text, size, font, maxWidth) : text;
    ctx.page.drawText(clipped, { x, y, size, font, color });
}

function textWidth(text: string, size: number, font: Fonts['regular']): number {
    return font.widthOfTextAtSize(text, size);
}

function shrinkToWidth(text: string, size: number, font: Fonts['regular'], maxWidth: number): string {
    if (textWidth(text, size, font) <= maxWidth) {
        return text;
    }
    let value = text;
    while (value.length > 1 && textWidth(`${value}…`, size, font) > maxWidth) {
        value = value.slice(0, -1);
    }
    return `${value}…`;
}

function drawRightText(ctx: PdfCtx, text: string, rightX: number, y: number, size: number, font: Fonts['regular'], color: RGB) {
    const width = textWidth(text, size, font);
    drawText(ctx, text, rightX - width, y, size, font, color);
}

function drawDivider(ctx: PdfCtx): void {
    ensureSpace(ctx, 12);
    ctx.y -= 8;
    ctx.page.drawLine({
        start: { x: MARGIN, y: ctx.y },
        end: { x: LETTER_WIDTH - MARGIN, y: ctx.y },
        thickness: 0.75,
        color: hex(PDF_COLORS.muted),
    });
    ctx.y -= 12;
}

function drawMonogram(ctx: PdfCtx, x: number, topY: number, size: number, initials: string): void {
    const box = size;
    const bottomY = topY - box;
    ctx.page.drawRectangle({ x, y: bottomY, width: box, height: box, color: hex(PDF_COLORS.blue), borderWidth: 0 });
    ctx.page.drawRectangle({ x, y: bottomY, width: box, height: box, borderWidth: 1.2, borderColor: hex(PDF_COLORS.navy), color: hex(PDF_COLORS.blue) });
    const label = initials.slice(0, 2).toUpperCase();
    const fontSize = Math.min(22, size * 0.38);
    const width = textWidth(label, fontSize, ctx.fonts.bold);
    drawText(ctx, label, x + (box - width) / 2, bottomY + box / 2 - fontSize / 3, fontSize, ctx.fonts.bold, hex(PDF_COLORS.white));
}

async function embedLogo(ctx: PdfCtx, input: SettlementPdfInput['company']['logo'], x: number, topY: number, box: number): Promise<void> {
    if (input.kind === 'monogram') {
        drawMonogram(ctx, x, topY, box, input.initials);
        return;
    }
    try {
        const image =
            input.mime === 'image/png'
                ? await ctx.doc.embedPng(input.bytes)
                : await ctx.doc.embedJpg(input.bytes);
        const dims = image.scale(1);
        const scale = Math.min(box / dims.width, box / dims.height);
        const width = dims.width * scale;
        const height = dims.height * scale;
        ctx.page.drawImage(image, {
            x: x + (box - width) / 2,
            y: topY - box + (box - height) / 2,
            width,
            height,
        });
    } catch {
        drawMonogram(ctx, x, topY, box, 'TV');
    }
}

function dotMcLine(dot: string | null, mc: string | null): string | null {
    const parts: string[] = [];
    if (dot?.trim()) {
        parts.push(`DOT #${dot.trim()}`);
    }
    if (mc?.trim()) {
        parts.push(`MC #${mc.trim()}`);
    }
    return parts.length ? parts.join(' · ') : null;
}

async function drawHeader(ctx: PdfCtx, input: SettlementPdfInput): Promise<void> {
    const { company, settlement } = input;
    const logoSize = 64;
    const headerTop = ctx.y;
    await embedLogo(ctx, company.logo, MARGIN, headerTop, logoSize);

    const centerX = MARGIN + logoSize + 16;
    const centerWidth = CONTENT_WIDTH * 0.42;
    let centerY = headerTop - 12;
    drawText(ctx, company.name, centerX, centerY, 12, ctx.fonts.bold, hex(PDF_COLORS.navy), centerWidth);
    centerY -= 14;
    const addressLines = [company.addressLine, company.cityStateZip, company.phone, company.email].filter(Boolean) as string[];
    for (const line of addressLines) {
        drawText(ctx, line, centerX, centerY, 9, ctx.fonts.regular, hex(PDF_COLORS.muted), centerWidth);
        centerY -= 12;
    }
    const authority = dotMcLine(company.dotNumber, company.mcNumber);
    if (authority) {
        drawText(ctx, authority, centerX, centerY, 9, ctx.fonts.regular, hex(PDF_COLORS.muted), centerWidth);
        centerY -= 12;
    }

    const rightX = LETTER_WIDTH - MARGIN;
    let rightY = headerTop - 12;
    drawRightText(ctx, 'SETTLEMENT STATEMENT', rightX, rightY, 12, ctx.fonts.bold, hex(PDF_COLORS.navy));
    rightY -= 16;
    const metaRows: Array<[string, string]> = [
        ['Statement #', settlement.statementNumber],
        ['Period Start', formatDisplayDate(settlement.periodStart)],
        ['Period End', formatDisplayDate(settlement.periodEnd)],
        [
            'Payment Ref',
            [settlement.paymentMethod, settlement.paymentReference].filter(Boolean).join(' · ') || '—',
        ],
        ['Pay Date', formatDisplayDate(settlement.paidAt ?? settlement.periodEnd)],
    ];
    for (const [label, value] of metaRows) {
        const labelText = `${label}: `;
        const labelWidth = textWidth(labelText, 9, ctx.fonts.bold);
        drawRightText(ctx, value, rightX, rightY, 9, ctx.fonts.regular, hex(PDF_COLORS.black));
        drawText(ctx, labelText, rightX - labelWidth - textWidth(value, 9, ctx.fonts.regular), rightY, 9, ctx.fonts.bold, hex(PDF_COLORS.navy));
        rightY -= 12;
    }

    ctx.y = Math.min(centerY, rightY) - 8;
    drawDivider(ctx);
}

function drawInfoBanner(ctx: PdfCtx, input: SettlementPdfInput): void {
    const bannerHeight = 72;
    ensureSpace(ctx, bannerHeight + 8);
    const bottom = ctx.y - bannerHeight;
    ctx.page.drawRectangle({
        x: MARGIN,
        y: bottom,
        width: CONTENT_WIDTH,
        height: bannerHeight,
        color: hex(PDF_COLORS.banner),
    });
    ctx.page.drawRectangle({
        x: MARGIN,
        y: bottom,
        width: 3,
        height: bannerHeight,
        color: hex(PDF_COLORS.blue),
    });

    const leftX = MARGIN + 12;
    const rightX = MARGIN + CONTENT_WIDTH / 2 + 8;
    let leftY = ctx.y - 18;
    const planLabel = input.payPlan?.name ?? formatPayPlanRate(input.payPlan);
    const leftRows: Array<[string, string]> = [
        ['Driver Type', DRIVER_TYPE_LABELS[input.settlement.driverType]],
        ['Unit / Truck', input.settlement.truckLabel ?? '—'],
        ['Pay Plan', planLabel],
        ['Status', SETTLEMENT_STATUS_LABELS[input.settlement.status]],
    ];
    for (const [label, value] of leftRows) {
        drawText(ctx, label, leftX, leftY, 8, ctx.fonts.bold, hex(PDF_COLORS.navy));
        drawText(ctx, value, leftX + 78, leftY, 8, ctx.fonts.regular, hex(PDF_COLORS.black), CONTENT_WIDTH / 2 - 100);
        leftY -= 14;
    }

    let rightY = ctx.y - 18;
    drawText(ctx, input.driver.name, rightX, rightY, 11, ctx.fonts.bold, hex(PDF_COLORS.navy), CONTENT_WIDTH / 2 - 16);
    rightY -= 14;
    const driverLines = [input.driver.addressLine, input.driver.cityStateZip, input.driver.email, input.driver.phone].filter(Boolean) as string[];
    for (const line of driverLines) {
        drawText(ctx, line, rightX, rightY, 9, ctx.fonts.regular, hex(PDF_COLORS.muted), CONTENT_WIDTH / 2 - 16);
        rightY -= 12;
    }

    ctx.y = bottom - 16;
}

type TableColumn = { title: string; width: number; align: 'left' | 'right' };

function drawTableHeader(ctx: PdfCtx, columns: TableColumn[]): void {
    ensureSpace(ctx, 22);
    const headerY = ctx.y;
    ctx.page.drawLine({
        start: { x: MARGIN, y: headerY },
        end: { x: LETTER_WIDTH - MARGIN, y: headerY },
        thickness: 1,
        color: hex(PDF_COLORS.navy),
    });
    ctx.y -= 14;
    let x = MARGIN;
    for (const column of columns) {
        const text = column.title.toUpperCase();
        if (column.align === 'right') {
            drawRightText(ctx, text, x + column.width, ctx.y, 8, ctx.fonts.bold, hex(PDF_COLORS.navy));
        } else {
            drawText(ctx, text, x, ctx.y, 8, ctx.fonts.bold, hex(PDF_COLORS.navy), column.width - 4);
        }
        x += column.width;
    }
    ctx.y -= 6;
    ctx.page.drawLine({
        start: { x: MARGIN, y: ctx.y },
        end: { x: LETTER_WIDTH - MARGIN, y: ctx.y },
        thickness: 0.5,
        color: hex(PDF_COLORS.muted),
    });
    ctx.y -= 10;
}

function drawTableRow(ctx: PdfCtx, columns: TableColumn[], cells: string[]): void {
    ensureSpace(ctx, 14);
    let x = MARGIN;
    for (let index = 0; index < columns.length; index += 1) {
        const column = columns[index];
        const cell = cells[index] ?? '';
        if (column.align === 'right') {
            drawRightText(ctx, cell, x + column.width, ctx.y, 9, ctx.fonts.regular, hex(PDF_COLORS.black));
        } else {
            drawText(ctx, cell, x, ctx.y, 9, ctx.fonts.regular, hex(PDF_COLORS.black), column.width - 4);
        }
        x += column.width;
    }
    ctx.y -= 13;
}

function drawSummaryBar(ctx: PdfCtx, label: string, periodCents: number, ytdCents: number, columns: TableColumn[]): void {
    ensureSpace(ctx, 22);
    const barHeight = 18;
    const bottom = ctx.y - barHeight;
    ctx.page.drawRectangle({ x: MARGIN, y: bottom, width: CONTENT_WIDTH, height: barHeight, color: hex(PDF_COLORS.bar) });
    drawText(ctx, label, MARGIN + 8, bottom + 5, 9, ctx.fonts.bold, hex(PDF_COLORS.navy));
    const periodCol = columns[columns.length - 2];
    const ytdCol = columns[columns.length - 1];
    let x = MARGIN;
    for (const column of columns.slice(0, -2)) {
        x += column.width;
    }
    drawRightText(ctx, formatUsd(periodCents), x + periodCol.width, bottom + 5, 9, ctx.fonts.bold, hex(PDF_COLORS.navy));
    x += periodCol.width;
    drawRightText(ctx, formatUsd(ytdCents), x + ytdCol.width, bottom + 5, 9, ctx.fonts.bold, hex(PDF_COLORS.navy));
    ctx.y = bottom - 10;
}

function drawNetBar(ctx: PdfCtx, columns: TableColumn[], netCents: number): void {
    ensureSpace(ctx, 24);
    const barHeight = 20;
    const bottom = ctx.y - barHeight;
    ctx.page.drawRectangle({ x: MARGIN, y: bottom, width: CONTENT_WIDTH, height: barHeight, color: hex(PDF_COLORS.navy) });
    drawText(ctx, 'NET PAYMENT', MARGIN + 8, bottom + 6, 10, ctx.fonts.bold, hex(PDF_COLORS.white));
    const periodCol = columns[columns.length - 2];
    let x = MARGIN;
    for (const column of columns.slice(0, -2)) {
        x += column.width;
    }
    drawRightText(ctx, formatUsd(netCents), x + periodCol.width, bottom + 6, 10, ctx.fonts.bold, hex(PDF_COLORS.white));
    ctx.y = bottom - 12;
}

function earningsColumns(): TableColumn[] {
    return [
        { title: 'Earnings', width: CONTENT_WIDTH * 0.34, align: 'left' },
        { title: 'Rate / Plan', width: CONTENT_WIDTH * 0.22, align: 'left' },
        { title: 'Qty / Miles', width: CONTENT_WIDTH * 0.14, align: 'left' },
        { title: 'This Period', width: CONTENT_WIDTH * 0.15, align: 'right' },
        { title: 'Year to Date', width: CONTENT_WIDTH * 0.15, align: 'right' },
    ];
}

function deductionsColumns(): TableColumn[] {
    return [
        { title: 'Deductions', width: CONTENT_WIDTH * 0.36, align: 'left' },
        { title: 'Category', width: CONTENT_WIDTH * 0.22, align: 'left' },
        { title: 'This Period', width: CONTENT_WIDTH * 0.21, align: 'right' },
        { title: 'Year to Date', width: CONTENT_WIDTH * 0.21, align: 'right' },
    ];
}

function deductionCategoryLabel(item: SettlementItemRecord): string {
    if (item.kind === 'fuel') {
        return 'Fuel';
    }
    if (item.kind === 'escrow') {
        return 'Escrow';
    }
    if (item.kind === 'recurring') {
        return 'Recurring';
    }
    if (item.kind === 'one_time_deduction') {
        return 'One-Time';
    }
    return DEDUCTION_CATEGORY_LABELS.other;
}

function rowMeta(input: SettlementPdfInput, item: SettlementItemRecord) {
    const key = itemYtdKey(item);
    const meta = input.lineMeta.get(key);
    const rate = meta?.ratePlan ?? formatPayPlanRate(input.payPlan);
    const qty = meta?.qtyMiles ?? '—';
    const periodAmount = item.included ? cents(item.amountCents) : 0;
    const ytdRaw = input.itemYtdCents.get(key) ?? 0;
    return { rate, qty, periodAmount, ytdAmount: Math.abs(ytdRaw) };
}

function drawEarningsSection(ctx: PdfCtx, input: SettlementPdfInput): void {
    const columns = earningsColumns();
    drawTableHeader(ctx, columns);
    const earningsItems = input.settlement.items.filter((item) => item.included && (item.kind === 'load' || item.kind === 'addition'));
    for (const item of earningsItems) {
        const { rate, qty, periodAmount, ytdAmount } = rowMeta(input, item);
        drawTableRow(ctx, columns, [item.description, rate, qty, formatUsd(periodAmount), formatUsd(ytdAmount)]);
    }
    const totals = periodTotalsFromItems(input.settlement.items);
    const grossPeriod = totals.grossPayCents + totals.additionsCents;
    drawSummaryBar(ctx, 'GROSS EARNINGS', grossPeriod, input.ytd.grossEarningsCents, columns);
}

function drawDeductionsSection(ctx: PdfCtx, input: SettlementPdfInput): void {
    const columns = deductionsColumns();
    drawTableHeader(ctx, columns);
    const items = input.settlement.items.filter(
        (item) => item.included && item.kind !== 'load' && item.kind !== 'addition',
    );
    for (const item of items) {
        const { periodAmount, ytdAmount } = rowMeta(input, item);
        drawTableRow(ctx, columns, [item.description, deductionCategoryLabel(item), formatUsd(periodAmount), formatUsd(ytdAmount)]);
    }
    const totals = periodTotalsFromItems(input.settlement.items);
    drawSummaryBar(ctx, 'TOTAL DEDUCTIONS', totals.deductionsCents, input.ytd.totalDeductionsCents, [
        ...columns.slice(0, -2),
        { title: 'This Period', width: columns[2].width, align: 'right' },
        { title: 'Year to Date', width: columns[3].width, align: 'right' },
    ]);
    drawNetBar(ctx, columns, input.settlement.netPayCents);
}

function drawYtdStrip(ctx: PdfCtx, input: SettlementPdfInput): void {
    ensureSpace(ctx, 52);
    const top = ctx.y;
    ctx.page.drawLine({ start: { x: MARGIN, y: top }, end: { x: LETTER_WIDTH - MARGIN, y: top }, thickness: 1, color: hex(PDF_COLORS.navy) });
    ctx.y -= 18;
    const colWidth = CONTENT_WIDTH / 3;
    const labels = ['YTD GROSS EARNINGS', 'YTD TOTAL DEDUCTIONS', 'YTD NET PAYMENT'];
    const values = [input.ytd.grossEarningsCents, input.ytd.totalDeductionsCents, input.ytd.netPaymentCents];
    for (let index = 0; index < 3; index += 1) {
        const x = MARGIN + colWidth * index + colWidth / 2;
        const labelWidth = textWidth(labels[index], 8, ctx.fonts.bold);
        drawText(ctx, labels[index], x - labelWidth / 2, ctx.y, 8, ctx.fonts.bold, hex(PDF_COLORS.navy));
        const value = formatUsd(values[index]);
        const valueWidth = textWidth(value, 11, ctx.fonts.bold);
        drawText(ctx, value, x - valueWidth / 2, ctx.y - 16, 11, ctx.fonts.bold, hex(PDF_COLORS.black));
    }
    ctx.y -= 32;
    ctx.page.drawLine({ start: { x: MARGIN, y: ctx.y }, end: { x: LETTER_WIDTH - MARGIN, y: ctx.y }, thickness: 1, color: hex(PDF_COLORS.navy) });
    ctx.y -= 14;
}

function drawFooter(ctx: PdfCtx, statementNumber: string): void {
    const text = `Generated with Tevu · Statement ${statementNumber}`;
    const size = 8;
    const width = textWidth(text, size, ctx.fonts.regular);
    drawText(ctx, text, LETTER_WIDTH - MARGIN - width, MARGIN - 8, size, ctx.fonts.regular, hex(PDF_COLORS.footer));
}

export async function buildSettlementPdfBytes(input: SettlementPdfInput): Promise<Uint8Array> {
    if (!input.company.logo || (input.company.logo.kind === 'image' && input.company.logo.bytes.byteLength === 0)) {
        input = {
            ...input,
            company: {
                ...input.company,
                logo: { kind: 'monogram', initials: companyInitials(input.company.name) },
            },
        };
    }

    const doc = await PDFDocument.create();
    const fonts: Fonts = {
        regular: await doc.embedFont(StandardFonts.Helvetica),
        bold: await doc.embedFont(StandardFonts.HelveticaBold),
    };
    const firstPage = doc.addPage([LETTER_WIDTH, LETTER_HEIGHT]);
    const ctx: PdfCtx = { doc, page: firstPage, fonts, y: LETTER_HEIGHT - MARGIN };

    await drawHeader(ctx, input);
    drawInfoBanner(ctx, input);
    drawEarningsSection(ctx, input);
    drawDeductionsSection(ctx, input);
    drawYtdStrip(ctx, input);

    const pages = doc.getPages();
    for (const page of pages) {
        const saved = ctx.page;
        ctx.page = page;
        drawFooter(ctx, input.settlement.statementNumber);
        ctx.page = saved;
    }

    return doc.save();
}