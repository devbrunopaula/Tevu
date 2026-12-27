import type { FuelType } from '@/lib/fuel/types';

export type ParsedFuelLine = {
    fuelType: FuelType;
    gallons: number;
    totalCents: number;
    pumpPricePerGallon: number | null;
    carrierDiscountPricePerGallon: number | null;
    discountCents: number | null;
};

export type ParsedFuelReceipt = {
    vendor: string | null;
    /** Noon UTC on the receipt date. Calendar day is stable for duplicate checks. */
    purchasedAt: string;
    /** Two-letter state code stored on `public.fuel_purchases.jurisdiction`. */
    jurisdiction: string | null;
    stationCity: string | null;
    stationAddress: string | null;
    receiptNumber: string | null;
    invoiceNumber: string | null;
    authCode: string | null;
    paymentMethod: string | null;
    vehicleExternalId: string | null;
    odometer: number | null;
    lines: ParsedFuelLine[];
};

const MONTHS: Record<string, number> = {
    jan: 1,
    january: 1,
    feb: 2,
    february: 2,
    mar: 3,
    march: 3,
    apr: 4,
    april: 4,
    may: 5,
    jun: 6,
    june: 6,
    jul: 7,
    july: 7,
    aug: 8,
    august: 8,
    sep: 9,
    sept: 9,
    september: 9,
    oct: 10,
    october: 10,
    nov: 11,
    november: 11,
    dec: 12,
    december: 12,
};

function normalizeReceiptText(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').trim();
}

export function moneyToCents(raw: string): number | null {
    const cleaned = raw.replace(/[$,\s]/g, '');
    const match = cleaned.match(/^(\d+)(?:\.(\d+))?$/);
    if (!match) {
        return null;
    }
    const dollars = Number(match[1]);
    const frac = match[2] ?? '';
    const cents = frac.length === 0 ? 0 : Number(frac.slice(0, 2).padEnd(2, '0'));
    const roundUp = frac.length > 2 && Number(frac[2]) >= 5;
    const total = dollars * 100 + cents + (roundUp ? 1 : 0);
    if (!Number.isFinite(total) || total < 0) {
        return null;
    }
    return total;
}

function parseDecimal(raw: string, scale: number): number | null {
    const cleaned = raw.replace(/[$,\s]/g, '');
    if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
        return null;
    }
    const value = Number(cleaned);
    if (!Number.isFinite(value)) {
        return null;
    }
    const factor = 10 ** scale;
    return Math.round(value * factor) / factor;
}

function nonZeroPrice(raw: string | undefined): number | null {
    if (!raw) {
        return null;
    }
    const price = parseDecimal(raw, 4);
    if (price == null || price <= 0) {
        return null;
    }
    return price;
}

function fuelTypeFromLabel(label: string): FuelType | null {
    const value = label.trim().toLowerCase();
    if (value === 'def' || /\bdef\b/.test(value)) {
        return 'def';
    }
    if (/\b(unlead|unleaded|gasoline|regular|gas)\b/.test(value)) {
        return 'gasoline';
    }
    if (value.includes('trk') || value.includes('dsl') || value.includes('diesel')) {
        return 'diesel';
    }
    return null;
}

function isoNoon(year: number, month: number, day: number): string | null {
    if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) {
        return null;
    }
    const stamp = new Date(Date.UTC(year, month - 1, day));
    if (stamp.getUTCFullYear() !== year || stamp.getUTCMonth() !== month - 1 || stamp.getUTCDate() !== day) {
        return null;
    }
    const monthText = String(month).padStart(2, '0');
    const dayText = String(day).padStart(2, '0');
    return `${year}-${monthText}-${dayText}T12:00:00.000Z`;
}

function parsePurchasedAt(text: string): string | null {
    const named = text.match(/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)?\.?\s*([A-Za-z]{3,9})\s+(\d{1,2}),\s*(\d{4})\b/);
    if (named) {
        const month = MONTHS[named[1].toLowerCase()];
        if (month) {
            const parsed = isoNoon(Number(named[3]), month, Number(named[2]));
            if (parsed) {
                return parsed;
            }
        }
    }
    const numeric = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
    if (!numeric) {
        return null;
    }
    return isoNoon(Number(numeric[3]), Number(numeric[1]), Number(numeric[2]));
}

function streetBefore(lines: string[], index: number): string | null {
    const previous = index > 0 ? lines[index - 1] : null;
    if (!previous || /truck stop|^store\s+\d+/i.test(previous)) {
        return null;
    }
    return previous;
}

function parseStation(text: string): { stationAddress: string | null; stationCity: string | null; jurisdiction: string | null } {
    const lines = text
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
    const cityLine = /^([A-Za-z][A-Za-z .'-]+),\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?$/;
    const plainLine = /^([A-Za-z][A-Za-z .'-]+)\s+([A-Z]{2})\s+\d{5}(?:-\d{4})?$/;

    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index] ?? '';
        const comma = line.match(cityLine);
        if (comma?.[1] && comma[2]) {
            return { stationAddress: streetBefore(lines, index), stationCity: comma[1].trim(), jurisdiction: comma[2] };
        }
        const plain = line.match(plainLine);
        if (plain?.[1] && plain[2]) {
            return { stationAddress: streetBefore(lines, index), stationCity: plain[1].trim(), jurisdiction: plain[2] };
        }
    }
    return { stationAddress: null, stationCity: null, jurisdiction: null };
}

function firstMatch(text: string, pattern: RegExp): string | null {
    const match = text.match(pattern);
    const value = match?.[1]?.trim() ?? '';
    return value || null;
}

function normalizeVehicleId(raw: string | null): string | null {
    if (!raw) {
        return null;
    }
    const value = raw.trim();
    if (!value || /^[xX*]+$/.test(value)) {
        return null;
    }
    return value.slice(0, 64);
}

function paymentMethod(text: string): string | null {
    if (/TCH Fleet/i.test(text)) {
        return 'TCH Fleet';
    }
    if (/\bCOMDATA\b/i.test(text)) {
        return 'COMDATA';
    }
    if (/\bCOMDA\b/i.test(text)) {
        return 'COMDA';
    }
    if (/\bEFS\b/i.test(text)) {
        return 'EFS';
    }
    return null;
}

function vendorName(text: string, fallback: string | null): string | null {
    if (/Pilot Flying J/i.test(text)) {
        return 'Pilot Flying J';
    }
    if (/TA Truck Stop/i.test(text)) {
        return 'TA Truck Stop';
    }
    if (/\bPetro\b/i.test(text)) {
        return 'Petro';
    }
    if (/Love'?s/i.test(text)) {
        return "Love's";
    }
    return fallback;
}

function readOdometer(text: string): number | null {
    const match = text.match(/Odom(?:eter)?\s*:?\s*([0-9,]{2,7})\b/i);
    if (!match?.[1]) {
        return null;
    }
    const value = Number(match[1].replace(/,/g, ''));
    if (!Number.isInteger(value) || value < 0) {
        return null;
    }
    return value;
}

type ReceiptHeader = Omit<ParsedFuelReceipt, 'lines' | 'purchasedAt'> & { purchasedAt: string | null };

function readHeader(text: string, fallbackVendor: string | null): ReceiptHeader {
    const station = parseStation(text);
    return {
        vendor: vendorName(text, fallbackVendor),
        purchasedAt: parsePurchasedAt(text),
        jurisdiction: station.jurisdiction,
        stationCity: station.stationCity,
        stationAddress: station.stationAddress,
        receiptNumber: firstMatch(text, /(?:Receipt|Tkt)\s*#?\s*:?\s*([A-Za-z0-9-]+)/i),
        invoiceNumber: firstMatch(text, /Invoice\s*(?:NO\.?|#)?\s*:?\s*([A-Za-z0-9-]+)/i),
        authCode: firstMatch(text, /Auth(?:orization|\.\s*Code|\s+Code|\s+No\.?)\s*:?\s*([A-Za-z0-9]+)/i),
        paymentMethod: paymentMethod(text),
        vehicleExternalId: normalizeVehicleId(firstMatch(text, /Vehicle\s*ID\s*:?\s*([A-Za-z0-9*]+)/i)),
        odometer: readOdometer(text),
    };
}

function line(partial: { fuelType: FuelType; gallons: number | null; totalCents: number | null; pumpPricePerGallon: number | null }): ParsedFuelLine | null {
    if (partial.gallons == null || partial.gallons <= 0 || partial.totalCents == null || partial.totalCents < 0) {
        return null;
    }
    return {
        fuelType: partial.fuelType,
        gallons: partial.gallons,
        totalCents: partial.totalCents,
        pumpPricePerGallon: partial.pumpPricePerGallon,
        carrierDiscountPricePerGallon: null,
        discountCents: null,
    };
}

function parseTaLines(text: string): ParsedFuelLine[] {
    const pattern = /(DIESEL\s*#\s*2|DEF|UNLEADED|GASOLINE)\s+([0-9]+(?:\.[0-9]+)?)\s*gal(?:lons)?\s*@\s*\$?\s*([0-9]+(?:\.[0-9]+)?)\s*\/\s*gal(?:lons)?\s*=\s*\$?\s*([0-9,]+\.[0-9]{2})/gi;
    const lines: ParsedFuelLine[] = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
        const fuelType = fuelTypeFromLabel(match[1] ?? '');
        const parsed = fuelType
            ? line({
                  fuelType,
                  gallons: parseDecimal(match[2] ?? '', 3),
                  pumpPricePerGallon: nonZeroPrice(match[3]),
                  totalCents: moneyToCents(match[4] ?? ''),
              })
            : null;
        if (parsed) {
            lines.push(parsed);
        }
    }
    return lines;
}

/**
 * The product row carries the real unit price (`1 TrDsl $5.139 $264.47`).
 * A following `Price/Gal: $0.000` line is a placeholder and is ignored.
 */
function parsePilotLines(text: string): ParsedFuelLine[] {
    const product = text.match(/\b(TrDsl|TRKDS|DIESEL(?:\s*#\s*2)?|DEF)\b\s+\$?\s*([0-9]+\.[0-9]+)\s+\$?\s*([0-9,]+\.[0-9]{2})/i);
    const gallons = parseDecimal(firstMatch(text, /Gallons:\s*([0-9]+(?:\.[0-9]+)?)/i) ?? '', 3);
    if (!product) {
        return [];
    }
    const fuelType = fuelTypeFromLabel(product[1] ?? '');
    const pumpFromProduct = nonZeroPrice(product[2]);
    const listed = firstMatch(text, /Price\s*\/\s*Gal:\s*\$?\s*([0-9]+(?:\.[0-9]+)?)/i);
    const pump = pumpFromProduct ?? nonZeroPrice(listed ?? undefined);
    const parsed = fuelType
        ? line({
              fuelType,
              gallons,
              pumpPricePerGallon: pump,
              totalCents: moneyToCents(product[3] ?? ''),
          })
        : null;
    return parsed ? [parsed] : [];
}

/**
 * Love's prints the brand as a logo. The text layer identifies the stop by
 * TRKDS, the ticket number, and the TCH Fleet card instead.
 */
function parseLovesLines(text: string): ParsedFuelLine[] {
    const label = text.match(/\b(TRKDS|TrDsl|DIESEL(?:\s*#\s*2)?|DEF)\b/i);
    const fuelType = label ? fuelTypeFromLabel(label[1] ?? '') : null;
    const gallons = parseDecimal(firstMatch(text, /Gallons:\s*([0-9]+(?:\.[0-9]+)?)/i) ?? '', 3);
    const listed = firstMatch(text, /Price\s*\/\s*Gal:\s*\$?\s*([0-9]+(?:\.[0-9]+)?)/i);
    const total = firstMatch(text, /Total:\s*\$?\s*([0-9,]+\.[0-9]{2})/i);
    const parsed = fuelType
        ? line({
              fuelType,
              gallons,
              pumpPricePerGallon: nonZeroPrice(listed ?? undefined),
              totalCents: total ? moneyToCents(total) : null,
          })
        : null;
    return parsed ? [parsed] : [];
}

function isPilotReceipt(text: string): boolean {
    return /\bTrDsl\b/i.test(text) || /Pilot Flying J/i.test(text);
}

function isLovesReceipt(text: string): boolean {
    return /\bTRKDS\b/i.test(text) || /TCH Fleet/i.test(text) || /Tkt\s*#/i.test(text);
}

function isTaReceipt(text: string): boolean {
    return /TA Truck Stop/i.test(text) || /DIESEL\s*#\s*2/i.test(text) || (/\bCOMDATA\b/i.test(text) && /\bDEF\b/i.test(text));
}

function finish(header: ReceiptHeader, lines: ParsedFuelLine[]): ParsedFuelReceipt | null {
    if (!header.purchasedAt || lines.length === 0) {
        return null;
    }
    return { ...header, purchasedAt: header.purchasedAt, lines };
}

export function parseFuelReceipt(text: string): ParsedFuelReceipt | null {
    const normalized = normalizeReceiptText(text);
    if (!normalized) {
        return null;
    }
    if (isPilotReceipt(normalized)) {
        return finish(readHeader(normalized, 'Pilot Flying J'), parsePilotLines(normalized));
    }
    if (isLovesReceipt(normalized)) {
        return finish(readHeader(normalized, "Love's"), parseLovesLines(normalized));
    }
    if (isTaReceipt(normalized)) {
        return finish(readHeader(normalized, 'TA Truck Stop'), parseTaLines(normalized));
    }
    return null;
}
