export const DEMO_LOAD_NUMBER_PREFIX = 'DEMO-';
export const DEMO_MARKER = '[DEMO]';
export const DEMO_RECEIPT_PREFIX = 'DEMO-';
export const DEMO_TRUCK_UNIT = '[DEMO] Unit 48';

/** Matches seeded and legacy dev demo freight bills (DEMO-123, DEMO-INROUTE, etc.). */
export function isDemoLoadNumber(loadNumber: string | null | undefined): boolean {
    const value = loadNumber?.trim() ?? '';
    if (!value) {
        return false;
    }
    const upper = value.toUpperCase();
    return upper.startsWith('DEMO-') || upper.startsWith('DEMO');
}

export function isDemoTaggedText(text: string | null | undefined): boolean {
    return (text ?? '').includes(DEMO_MARKER);
}

export function isDemoFuelReceipt(receiptNumber: string | null | undefined, vendor: string | null | undefined): boolean {
    const receipt = receiptNumber?.trim() ?? '';
    if (receipt.toUpperCase().startsWith(DEMO_RECEIPT_PREFIX)) {
        return true;
    }
    return isDemoTaggedText(vendor);
}

export function isDemoContactRow(fullName: string | null | undefined, company: string | null | undefined): boolean {
    return isDemoTaggedText(fullName) || isDemoTaggedText(company);
}

export function isDemoDocumentFileName(fileName: string | null | undefined): boolean {
    return isDemoTaggedText(fileName);
}

export function isDemoTruckUnitNumber(value: string | null | undefined): boolean {
    return isDemoTaggedText(value);
}

/** Ensures demo-only matchers never treat ordinary production-style values as demo. */
export function isClearlyNonDemoSample(input: {
    loadNumber: string;
    contactName: string;
    fileName: string;
    receiptNumber: string;
}): boolean {
    return (
        !isDemoLoadNumber(input.loadNumber) &&
        !isDemoContactRow(input.contactName, null) &&
        !isDemoDocumentFileName(input.fileName) &&
        !isDemoFuelReceipt(input.receiptNumber, null)
    );
}