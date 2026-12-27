export const FUEL_RECEIPT_OCR_ENV = 'FUEL_RECEIPT_OCR_API_KEY';

export type InboundOcrExtractor = (input: { bytes: Uint8Array; mimeType: string; fileName: string }) => Promise<string>;

/** True only when an OCR API key is present. Tests leave this unset so extraction stays offline. */
export function fuelReceiptOcrConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
    return Boolean(env[FUEL_RECEIPT_OCR_ENV]?.trim());
}
