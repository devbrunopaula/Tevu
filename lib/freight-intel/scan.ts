import { readGeminiApiKey, primaryGeminiOcrModel, GEMINI_OCR_FALLBACK_MODEL } from '@/lib/fuel-ocr';
import { parseCalculatorNumber } from '@/lib/freight-intel/calculator';
import { z } from 'zod';

export const SCAN_MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const scanResultSchema = z.object({
    pickup: z.string().nullable(),
    dropoff: z.string().nullable(),
    offer: z.number().nullable(),
    loadedMiles: z.number().nullable(),
    deadheadMiles: z.number().nullable(),
    tripDays: z.number().nullable(),
    confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});

export type ScanResult = z.infer<typeof scanResultSchema>;

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;

export function parseLoadBoardText(text: string): ScanResult {
    const pickup = text.match(/(?:pickup|origin|from)[:\s]+([A-Za-z .'-]+,\s*[A-Z]{2})/i)?.[1] ?? text.match(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)?,\s*[A-Z]{2})\b/)?.[1] ?? null;
    const dropoff =
        text.match(/(?:drop(?:-|\s)?off|destination|to|deliver(?:y)?)[:\s]+([A-Za-z .'-]+,\s*[A-Z]{2})/i)?.[1] ??
        null;
    const offerMatch = text.match(/(?:offer|rate|pay|total)[:\s$]*([0-9][0-9,]*(?:\.\d{2})?)/i) ?? text.match(/\$([0-9][0-9,]*(?:\.\d{2})?)/);
    const loadedMatch = text.match(/(?:loaded|miles|mi)[:\s]*([0-9][0-9,]*(?:\.\d+)?)/i);
    const dhMatch = text.match(/(?:deadhead|dh|empty)[:\s]*([0-9][0-9,]*(?:\.\d+)?)/i);
    const daysMatch = text.match(/(?:days|trip)[:\s]*([0-9]+(?:\.\d+)?)/i);
    return {
        pickup: pickup?.trim() ?? null,
        dropoff: dropoff?.trim() ?? null,
        offer: offerMatch ? parseCalculatorNumber(offerMatch[1]!) : null,
        loadedMiles: loadedMatch ? parseCalculatorNumber(loadedMatch[1]!) : null,
        deadheadMiles: dhMatch ? parseCalculatorNumber(dhMatch[1]!) : null,
        tripDays: daysMatch ? parseCalculatorNumber(daysMatch[1]!) : null,
        confidence: pickup && dropoff && offerMatch ? 'medium' : 'low',
    };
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
        'Read this freight load-board screenshot. Return one JSON object only with keys pickup, dropoff, offer, loadedMiles, deadheadMiles, tripDays, confidence. pickup and dropoff must be "City, ST". offer is dollars as a number. loadedMiles, deadheadMiles, and tripDays are numbers. confidence is high, medium, or low. Use null when a field is missing.';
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
            if (parsed.success) return parsed.data;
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
