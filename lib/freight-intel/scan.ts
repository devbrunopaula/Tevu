import { readGeminiApiKey, primaryGeminiOcrModel, GEMINI_OCR_FALLBACK_MODEL } from '@/lib/fuel-ocr';
import { parseCalculatorNumber } from '@/lib/freight-intel/calculator';
import { emptyScanFields, mergeScanResults, resolveScanTripDays, SCAN_MAX_SCREENSHOTS, type ScanFields } from '@/lib/freight-intel/scan-merge';
import { z } from 'zod';

export const SCAN_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export { SCAN_MAX_SCREENSHOTS, mergeScanResults, filledScanFields } from '@/lib/freight-intel/scan-merge';
export type { ScanFields } from '@/lib/freight-intel/scan-merge';

export const scanResultSchema = z.object({
    pickup: z.string().nullable().optional(),
    dropoff: z.string().nullable().optional(),
    offer: z.number().nullable().optional(),
    loadedMiles: z.number().nullable().optional(),
    deadheadMiles: z.number().nullable().optional(),
    tripDays: z.number().nullable().optional(),
    pickupEarliest: z.string().nullable().optional(),
    pickupLatest: z.string().nullable().optional(),
    dropoffEarliest: z.string().nullable().optional(),
    dropoffLatest: z.string().nullable().optional(),
    agency: z.string().nullable().optional(),
    weightLbs: z.number().nullable().optional(),
    confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});

export type ScanResult = ScanFields;

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;

function normalizeScanResult(value: z.infer<typeof scanResultSchema>): ScanResult {
    return {
        ...emptyScanFields(),
        pickup: value.pickup?.trim() || null,
        dropoff: value.dropoff?.trim() || null,
        offer: value.offer ?? null,
        loadedMiles: value.loadedMiles ?? null,
        deadheadMiles: value.deadheadMiles ?? null,
        tripDays: value.tripDays ?? null,
        pickupEarliest: value.pickupEarliest?.trim() || null,
        pickupLatest: value.pickupLatest?.trim() || null,
        dropoffEarliest: value.dropoffEarliest?.trim() || null,
        dropoffLatest: value.dropoffLatest?.trim() || null,
        agency: value.agency?.trim() || null,
        weightLbs: value.weightLbs ?? null,
        confidence: value.confidence,
    };
}

export function parseLoadBoardText(text: string): ScanResult {
    const pickup = text.match(/(?:pickup|origin|from)[:\s]+([A-Za-z .'-]+,\s*[A-Z]{2})/i)?.[1] ?? text.match(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)?,\s*[A-Z]{2})\b/)?.[1] ?? null;
    const dropoff = text.match(/(?:drop(?:-|\s)?off|destination|to|deliver(?:y)?)[:\s]+([A-Za-z .'-]+,\s*[A-Z]{2})/i)?.[1] ?? null;
    const offerMatch = text.match(/(?:offer|rate|pay|total)[:\s$]*([0-9][0-9,]*(?:\.\d{2})?)/i) ?? text.match(/\$([0-9][0-9,]*(?:\.\d{2})?)/);
    const loadedMatch = text.match(/(?:loaded|miles|mi)[:\s]*([0-9][0-9,]*(?:\.\d+)?)/i);
    const dhMatch = text.match(/(?:deadhead|dh|empty)[:\s]*([0-9][0-9,]*(?:\.\d+)?)/i);
    const daysMatch = text.match(/(?:days|trip)[:\s]*([0-9]+(?:\.\d+)?)/i);
    const agencyMatch = text.match(/(?:agency|broker)[:\s]+([A-Za-z0-9][A-Za-z0-9 .&'-]{1,40})/i);
    const weightMatch = text.match(/(?:weight|lbs)[:\s]*([0-9][0-9,]*)/i);
    const pickupWindow = text.match(/(?:pickup|pick(?:\s|-)?up)[^\n]{0,48}?(\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{1,2}:\d{2}\s*[AaPp][Mm])?)(?:\s*(?:-|–|—|to)\s*(\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{1,2}:\d{2}\s*[AaPp][Mm])?))?/i);
    const dropoffWindow = text.match(/(?:drop(?:-|\s)?off|deliver(?:y)?)[^\n]{0,48}?(\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{1,2}:\d{2}\s*[AaPp][Mm])?)(?:\s*(?:-|–|—|to)\s*(\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{1,2}:\d{2}\s*[AaPp][Mm])?))?/i);
    const parsed: ScanResult = {
        ...emptyScanFields(),
        pickup: pickup?.trim() ?? null,
        dropoff: dropoff?.trim() ?? null,
        offer: offerMatch ? parseCalculatorNumber(offerMatch[1]!) : null,
        loadedMiles: loadedMatch ? parseCalculatorNumber(loadedMatch[1]!) : null,
        deadheadMiles: dhMatch ? parseCalculatorNumber(dhMatch[1]!) : null,
        tripDays: daysMatch ? parseCalculatorNumber(daysMatch[1]!) : null,
        pickupEarliest: pickupWindow?.[1] ?? null,
        pickupLatest: pickupWindow?.[2] ?? pickupWindow?.[1] ?? null,
        dropoffEarliest: dropoffWindow?.[1] ?? null,
        dropoffLatest: dropoffWindow?.[2] ?? dropoffWindow?.[1] ?? null,
        agency: agencyMatch?.[1]?.trim() ?? null,
        weightLbs: weightMatch ? parseCalculatorNumber(weightMatch[1]!) : null,
        confidence: pickup && dropoff && offerMatch ? 'medium' : 'low',
    };
    parsed.tripDays = resolveScanTripDays(parsed);
    return parsed;
}

function decodeImage(base64: string, mimeType: string): { base64: string; mimeType: (typeof ALLOWED_MIME)[number] } | { error: string } {
    if (!ALLOWED_MIME.includes(mimeType as (typeof ALLOWED_MIME)[number])) {
        return { error: 'Upload a JPEG, PNG, or WebP screenshot.' };
    }
    const cleaned = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
    const bytes = Buffer.byteLength(cleaned, 'base64');
    if (bytes <= 0 || bytes > SCAN_MAX_IMAGE_BYTES) {
        return { error: 'Screenshot must be 10 MB or smaller.' };
    }
    return { base64: cleaned, mimeType: mimeType as (typeof ALLOWED_MIME)[number] };
}

async function geminiScan(base64: string, mimeType: string, fetchFn: typeof fetch = fetch): Promise<ScanResult | null> {
    const apiKey = readGeminiApiKey();
    if (!apiKey) return null;
    const prompt =
        'Read this freight load-board screenshot. Return one JSON object only with keys pickup, dropoff, offer, loadedMiles, deadheadMiles, tripDays, pickupEarliest, pickupLatest, dropoffEarliest, dropoffLatest, agency, weightLbs, confidence. pickup and dropoff must be "City, ST". offer is dollars as a number. loadedMiles, deadheadMiles, tripDays, and weightLbs are numbers. pickupEarliest, pickupLatest, dropoffEarliest, and dropoffLatest are appointment window bounds as "M/D/YY h:mm AM/PM" or ISO strings. agency is the broker or agency name. confidence is high, medium, or low. Use null when a field is missing. When a pickup window is present, compute tripDays from latest pickup to earliest delivery, never from earliest pickup to latest delivery. Hours of Service running time is (loadedMiles + deadheadMiles) / 650 shifts, 11 drive hours per shift, plus a 10-hour reset between shifts, converted to days and rounded up to the nearest 0.5 day. Return tripDays only when that unavoidable latest-pickup to earliest-delivery window is longer than the HOS running time; otherwise return tripDays as null so the calculator can use HOS.';
    const models = [primaryGeminiOcrModel(), GEMINI_OCR_FALLBACK_MODEL];
    for (const model of models) {
        const response = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [
                    {
                        parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: base64 } }],
                    },
                ],
                generationConfig: { responseMimeType: 'application/json' },
            }),
            signal: AbortSignal.timeout(20_000),
        });
        if (!response.ok) continue;
        const body = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
        const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
        try {
            const parsed = scanResultSchema.safeParse(JSON.parse(text));
            if (parsed.success) {
                const result = normalizeScanResult(parsed.data);
                result.tripDays = resolveScanTripDays(result);
                return result;
            }
        } catch {
            const fallback = parseLoadBoardText(text);
            if (fallback.pickup || fallback.offer) return fallback;
        }
    }
    return null;
}

export async function scanLoadScreenshot(input: {
    imageBase64: string;
    mimeType: string;
    fetchFn?: typeof fetch;
}): Promise<{ ok: true; result: ScanResult } | { ok: false; status: number; error: string }> {
    const decoded = decodeImage(input.imageBase64, input.mimeType);
    if ('error' in decoded) {
        return { ok: false, status: 400, error: decoded.error };
    }
    const vision = await geminiScan(decoded.base64, decoded.mimeType, input.fetchFn);
    if (vision) {
        return { ok: true, result: vision };
    }
    if (!readGeminiApiKey()) {
        return { ok: false, status: 503, error: 'Screenshot scanning is not configured yet. Enter the load details by hand.' };
    }
    return { ok: false, status: 502, error: 'Could not read that screenshot. Try a clearer image or enter the fields yourself.' };
}

export type ScanScreenshotInput = { imageBase64: string; mimeType: string };

export type ScanScreenshotOutcome = {
    index: number;
    ok: boolean;
    result?: ScanResult;
    error?: string;
    status?: number;
};

export async function scanLoadScreenshots(input: {
    images: ScanScreenshotInput[];
    fetchFn?: typeof fetch;
}): Promise<
    | { ok: true; result: ScanResult; screenshots: ScanScreenshotOutcome[] }
    | { ok: false; status: number; error: string; screenshots: ScanScreenshotOutcome[] }
> {
    if (input.images.length < 1 || input.images.length > SCAN_MAX_SCREENSHOTS) {
        return { ok: false, status: 400, error: 'Upload 1 to 5 load-board screenshots.', screenshots: [] };
    }
    const screenshots: ScanScreenshotOutcome[] = [];
    for (let index = 0; index < input.images.length; index += 1) {
        const image = input.images[index]!;
        const outcome = await scanLoadScreenshot({ ...image, fetchFn: input.fetchFn });
        if (outcome.ok) {
            screenshots.push({ index, ok: true, result: outcome.result });
        } else {
            screenshots.push({ index, ok: false, error: outcome.error, status: outcome.status });
        }
    }
    const merged = mergeScanResults(screenshots.map((shot) => shot.result));
    const successes = screenshots.filter((shot) => shot.ok);
    if (successes.length === 0) {
        const first = screenshots[0];
        return {
            ok: false,
            status: first?.status ?? 502,
            error: first?.error ?? 'Could not read those screenshots.',
            screenshots,
        };
    }
    return { ok: true, result: merged, screenshots };
}
