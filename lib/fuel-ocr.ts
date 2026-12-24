import { readBearerToken } from '@/lib/api/v1-guard';
import { loadAccount, type LoadedAccount } from '@/lib/auth/account';
import { getSupabaseEnv, SupabaseNotConfiguredError } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { createClient as createSupabaseJwtClient } from '@supabase/supabase-js';
import { z } from 'zod';

export const FUEL_OCR_MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const ALLOWED_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;

export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIME)[number];

export const fuelOcrFuelTypeSchema = z.enum(['diesel', 'def', 'gasoline', 'reefer', 'other']);

export const fuelOcrConfidenceSchema = z.enum(['high', 'medium', 'low']);

export const fuelOcrResultSchema = z.object({
    vendor: z.string().nullable(),
    purchased_at: z.string().nullable(),
    station_city: z.string().nullable(),
    jurisdiction: z.string().nullable(),
    station_address: z.string().nullable(),
    fuel_type: fuelOcrFuelTypeSchema,
    gallons: z.number().nullable(),
    pump_price_per_gallon: z.number().nullable(),
    carrier_discount_price_per_gallon: z.number().nullable(),
    discount_cents: z.number().int().nullable(),
    total_cents: z.number().int().nullable(),
    diesel_total_cents: z.number().int().nullable(),
    def_gallons: z.number().nullable(),
    def_price_per_gallon: z.number().nullable(),
    def_total_cents: z.number().int().nullable(),
    payment_method: z.string().nullable(),
    receipt_number: z.string().nullable(),
    invoice_number: z.string().nullable(),
    auth_code: z.string().nullable(),
    odometer: z.number().int().nullable(),
    confidence: fuelOcrConfidenceSchema,
    notes: z.string().nullable(),
});

export type FuelOcrResult = z.infer<typeof fuelOcrResultSchema>;

function normalizeFuelOcrRequestBody(value: unknown): unknown {
    if (typeof value !== 'object' || value === null) {
        return value;
    }
    const record = value as Record<string, unknown>;
    return {
        receiptImageBase64: record.receiptImageBase64 ?? record.receipt_image_base64,
        receiptMimeType: record.receiptMimeType ?? record.receipt_mime_type,
        odometerImageBase64: record.odometerImageBase64 ?? record.odometer_image_base64,
        odometerMimeType: record.odometerMimeType ?? record.odometer_mime_type,
    };
}

const fuelOcrRequestObjectSchema = z
    .object({
        receiptImageBase64: z.string().min(1).optional(),
        receiptMimeType: z.enum(ALLOWED_IMAGE_MIME).default('image/jpeg'),
        odometerImageBase64: z.string().min(1).optional(),
        odometerMimeType: z.enum(ALLOWED_IMAGE_MIME).default('image/jpeg'),
    })
    .superRefine((value, ctx) => {
        if (!value.receiptImageBase64?.trim() && !value.odometerImageBase64?.trim()) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Send at least one of receiptImageBase64 or odometerImageBase64.',
                path: ['receiptImageBase64'],
            });
        }
    });

export const fuelOcrRequestSchema = z.preprocess(normalizeFuelOcrRequestBody, fuelOcrRequestObjectSchema);

export type FuelOcrRequest = z.infer<typeof fuelOcrRequestSchema>;

export type DecodedFuelImage = {
    base64: string;
    mimeType: AllowedImageMime;
    byteLength: number;
};

export type FuelImageDecodeError = { error: string };

const DATA_URL_PREFIX = /^data:image\/(?:jpeg|png|webp);base64,/i;

export function stripBase64DataUrl(value: string): string {
    return value.trim().replace(DATA_URL_PREFIX, '').replace(/\s+/g, '');
}

export function decodeFuelOcrImage(base64Input: string, mimeType: string): DecodedFuelImage | FuelImageDecodeError {
    const trimmedMime = mimeType.trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIME.includes(trimmedMime as AllowedImageMime)) {
        return { error: `Unsupported image type: ${mimeType}` };
    }
    const base64 = stripBase64DataUrl(base64Input);
    if (!base64) {
        return { error: 'Image payload is empty.' };
    }
    if (!/^[A-Za-z0-9+/]+=*$/.test(base64)) {
        return { error: 'Image payload is not valid base64.' };
    }
    let byteLength: number;
    try {
        byteLength = Buffer.from(base64, 'base64').byteLength;
    } catch {
        return { error: 'Image payload could not be decoded.' };
    }
    if (byteLength === 0) {
        return { error: 'Image payload is empty.' };
    }
    if (byteLength > FUEL_OCR_MAX_IMAGE_BYTES) {
        return { error: `Each image must be at most ${FUEL_OCR_MAX_IMAGE_BYTES} bytes.` };
    }
    return { base64, mimeType: trimmedMime as AllowedImageMime, byteLength };
}

function emptyStringToNull(value: unknown): string | null {
    if (value === null || value === undefined) {
        return null;
    }
    const text = String(value).trim();
    return text ? text : null;
}

function toNumberOrNull(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function toIntOrNull(value: unknown): number | null {
    const parsed = toNumberOrNull(value);
    if (parsed === null) {
        return null;
    }
    return Math.round(parsed);
}

function normalizeJurisdiction(value: unknown): string | null {
    const text = emptyStringToNull(value);
    if (!text) {
        return null;
    }
    const upper = text.toUpperCase();
    if (/^[A-Z]{2}$/.test(upper)) {
        return upper;
    }
    return upper.slice(0, 2);
}

function normalizeFuelType(value: unknown): z.infer<typeof fuelOcrFuelTypeSchema> {
    const text = emptyStringToNull(value)?.toLowerCase();
    const parsed = fuelOcrFuelTypeSchema.safeParse(text);
    if (parsed.success) {
        return parsed.data;
    }
    if (text?.includes('def') || text?.includes('urea')) {
        return 'def';
    }
    if (text?.includes('reefer') || text?.includes('refriger')) {
        return 'reefer';
    }
    if (text?.includes('gas') || text?.includes('unleaded')) {
        return 'gasoline';
    }
    if (text?.includes('diesel') || text?.includes('ulsd') || text?.includes('trk') || text?.includes('ds')) {
        return 'diesel';
    }
    return 'other';
}

function normalizeConfidence(value: unknown): z.infer<typeof fuelOcrConfidenceSchema> {
    const parsed = fuelOcrConfidenceSchema.safeParse(emptyStringToNull(value)?.toLowerCase());
    return parsed.success ? parsed.data : 'low';
}

function receiptHasSeparateDefLine(record: Record<string, unknown>, fuelType: z.infer<typeof fuelOcrFuelTypeSchema>): boolean {
    if (fuelType === 'def' || fuelType === 'gasoline') {
        return false;
    }
    return (
        toNumberOrNull(record.def_gallons) != null ||
        toNumberOrNull(record.def_price_per_gallon) != null ||
        toIntOrNull(record.def_total_cents) != null
    );
}

export function normalizeFuelOcrResult(raw: unknown): FuelOcrResult {
    const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    const fuelType = normalizeFuelType(record.fuel_type);
    const combinedDieselAndDef = receiptHasSeparateDefLine(record, fuelType);
    const candidate = {
        vendor: emptyStringToNull(record.vendor),
        purchased_at: emptyStringToNull(record.purchased_at),
        station_city: emptyStringToNull(record.station_city),
        jurisdiction: normalizeJurisdiction(record.jurisdiction),
        station_address: emptyStringToNull(record.station_address),
        fuel_type: combinedDieselAndDef ? 'diesel' : fuelType,
        gallons: toNumberOrNull(record.gallons),
        pump_price_per_gallon: toNumberOrNull(record.pump_price_per_gallon),
        carrier_discount_price_per_gallon: toNumberOrNull(record.carrier_discount_price_per_gallon),
        discount_cents: toIntOrNull(record.discount_cents),
        total_cents: toIntOrNull(record.total_cents),
        diesel_total_cents: combinedDieselAndDef ? toIntOrNull(record.diesel_total_cents) : null,
        def_gallons: combinedDieselAndDef ? toNumberOrNull(record.def_gallons) : null,
        def_price_per_gallon: combinedDieselAndDef ? toNumberOrNull(record.def_price_per_gallon) : null,
        def_total_cents: combinedDieselAndDef ? toIntOrNull(record.def_total_cents) : null,
        payment_method: emptyStringToNull(record.payment_method),
        receipt_number: emptyStringToNull(record.receipt_number),
        invoice_number: emptyStringToNull(record.invoice_number),
        auth_code: emptyStringToNull(record.auth_code),
        odometer: toIntOrNull(record.odometer),
        confidence: normalizeConfidence(record.confidence),
        notes: emptyStringToNull(record.notes),
    };
    return fuelOcrResultSchema.parse(candidate);
}

export function parseFuelOcrJsonText(text: string): FuelOcrResult | null {
    const trimmed = text.trim();
    if (!trimmed) {
        return null;
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(trimmed);
    } catch {
        const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
        if (!fenced) {
            return null;
        }
        try {
            parsed = JSON.parse(fenced);
        } catch {
            return null;
        }
    }
    try {
        return normalizeFuelOcrResult(parsed);
    } catch {
        return null;
    }
}

export function parseGeminiGenerateContentPayload(payload: unknown): string | null {
    if (typeof payload !== 'object' || payload === null) {
        return null;
    }
    const candidates = (payload as { candidates?: unknown }).candidates;
    if (!Array.isArray(candidates) || candidates.length === 0) {
        return null;
    }
    const first = candidates[0];
    if (typeof first !== 'object' || first === null) {
        return null;
    }
    const parts = (first as { content?: { parts?: unknown } }).content?.parts;
    if (!Array.isArray(parts)) {
        return null;
    }
    const chunks: string[] = [];
    for (const part of parts) {
        if (typeof part === 'object' && part !== null && typeof (part as { text?: unknown }).text === 'string') {
            chunks.push((part as { text: string }).text);
        }
    }
    const joined = chunks.join('\n').trim();
    return joined || null;
}

export function buildFuelOcrPrompt(input: { hasReceipt: boolean; hasOdometer: boolean }): string {
    const sections: string[] = [
        'You extract structured fuel purchase data from US commercial truck-stop fuel receipts and truck dashboard odometer photos.',
        'Receipts may come from Love\'s, Pilot, Flying J, TA, Petro, Sapp Bros, Speedway, or independent stations.',
        'Return one JSON object only. Use null when a field is missing or unreadable.',
        'Fields: vendor, purchased_at (YYYY-MM-DD or ISO timestamp), station_city, jurisdiction (2-letter US state, uppercase), station_address, fuel_type (diesel|def|gasoline|reefer|other), gallons, pump_price_per_gallon, carrier_discount_price_per_gallon, discount_cents (integer), total_cents (integer grand receipt total in cents), diesel_total_cents (integer diesel line subtotal in cents, or null), def_gallons, def_price_per_gallon, def_total_cents (integer DEF line subtotal in cents, or null), payment_method (Comdata, EFS, WEX, Fleet One, Visa, Mastercard, Cash, etc.), receipt_number, invoice_number, auth_code, odometer (integer miles), confidence (high|medium|low), notes.',
        'On truck-stop receipts (TA, Petro, Pilot, Flying J, Love\'s, Sapp Bros, and similar), scan every product line. Look for DEF, Diesel Exhaust Fluid, Bulk DEF, Urea, or separate DEF rows in addition to diesel/ULSD.',
        'When diesel and DEF both appear on the same receipt: set fuel_type to diesel; put diesel gallons ONLY in gallons (never add DEF gallons into gallons — IFTA diesel volume must stay exact); put diesel pump price in pump_price_per_gallon; put diesel line subtotal in diesel_total_cents; put DEF gallons in def_gallons, DEF price per gallon in def_price_per_gallon, and DEF line subtotal in def_total_cents; put the printed receipt grand total (diesel + DEF + tax) in total_cents.',
        'When the receipt has only one fuel product: set diesel_total_cents, def_gallons, def_price_per_gallon, and def_total_cents to null. For DEF-only purchases use fuel_type def and put DEF gallons in gallons; for diesel-only use fuel_type diesel.',
        'Convert dollar amounts to integer cents. When both carrier discount and pump price appear, populate both price fields and discount_cents when visible.',
    ];
    if (input.hasReceipt) {
        sections.push('Read the fuel receipt image carefully, including faint thermal print and multi-product lines.');
    }
    if (input.hasOdometer) {
        sections.push('Read the dashboard odometer photo for the current mileage integer. If the receipt also shows odometer, prefer the dedicated odometer photo when clearer.');
    }
    if (input.hasReceipt && !input.hasOdometer) {
        sections.push('Odometer may still appear on the receipt; capture it when printed.');
    }
    return sections.join(' ');
}

export type FuelOcrEnv = Record<string, string | undefined>;

export function readGeminiApiKey(env: FuelOcrEnv = process.env): string | null {
    const key = env.GEMINI_API_KEY?.trim();
    return key || null;
}

export function primaryGeminiOcrModel(env: FuelOcrEnv = process.env): string {
    return env.GEMINI_OCR_MODEL?.trim() || 'gemini-2.5-flash';
}

export const GEMINI_OCR_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

export type FuelOcrImagePart = {
    mimeType: AllowedImageMime;
    base64: string;
    role: 'receipt' | 'odometer';
};

export type GeminiGenerateContentOptions = {
    apiKey: string;
    model: string;
    prompt: string;
    images: FuelOcrImagePart[];
    fetchFn?: typeof fetch;
    fallbackModel?: string;
};

export type GeminiGenerateContentResult =
    | { ok: true; text: string; model: string }
    | { ok: false; status: number; message: string; retryable: boolean };

function geminiUrl(model: string, apiKey: string): string {
    return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

function geminiRequestBody(prompt: string, images: FuelOcrImagePart[]) {
    const parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }> = [{ text: prompt }];
    for (const image of images) {
        const label = image.role === 'receipt' ? 'Fuel receipt image.' : 'Truck dashboard odometer image.';
        parts.push({ text: label });
        parts.push({ inline_data: { mime_type: image.mimeType, data: image.base64 } });
    }
    return {
        contents: [{ role: 'user', parts }],
        generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
        },
    };
}

function geminiFailureMessage(payload: unknown, status: number): string {
    if (typeof payload === 'object' && payload !== null) {
        const error = (payload as { error?: { message?: string } }).error?.message;
        if (error?.trim()) {
            return error.trim();
        }
    }
    return `Gemini OCR request failed with status ${status}.`;
}

async function callGeminiOnce(
    model: string,
    options: GeminiGenerateContentOptions,
): Promise<GeminiGenerateContentResult> {
    const fetchFn = options.fetchFn ?? fetch;
    const response = await fetchFn(geminiUrl(model, options.apiKey), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(geminiRequestBody(options.prompt, options.images)),
    });
    let payload: unknown = null;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }
    if (!response.ok) {
        return {
            ok: false,
            status: response.status,
            message: geminiFailureMessage(payload, response.status),
            retryable: response.status === 404 || response.status === 429,
        };
    }
    const text = parseGeminiGenerateContentPayload(payload);
    if (!text) {
        return { ok: false, status: 502, message: 'Gemini OCR returned an empty response.', retryable: false };
    }
    return { ok: true, text, model };
}

export async function geminiGenerateFuelOcrJson(options: GeminiGenerateContentOptions): Promise<GeminiGenerateContentResult> {
    const fallback = options.fallbackModel ?? GEMINI_OCR_FALLBACK_MODEL;
    const primary = await callGeminiOnce(options.model, options);
    if (primary.ok) {
        return primary;
    }
    if (primary.retryable && options.model !== fallback) {
        return callGeminiOnce(fallback, { ...options, model: fallback });
    }
    return primary;
}

export type RunFuelOcrInput = {
    request: FuelOcrRequest;
    env?: FuelOcrEnv;
    fetchFn?: typeof fetch;
};

export type RunFuelOcrSuccess = { ok: true; result: FuelOcrResult; model: string };

export type RunFuelOcrFailure = { ok: false; status: number; error: string };

export async function runFuelOcr(input: RunFuelOcrInput): Promise<RunFuelOcrSuccess | RunFuelOcrFailure> {
    const env = input.env ?? process.env;
    const apiKey = readGeminiApiKey(env);
    if (!apiKey) {
        return { ok: false, status: 503, error: 'Fuel receipt OCR is not configured yet.' };
    }

    const images: FuelOcrImagePart[] = [];
    if (input.request.receiptImageBase64?.trim()) {
        const decoded = decodeFuelOcrImage(input.request.receiptImageBase64, input.request.receiptMimeType);
        if ('error' in decoded) {
            return { ok: false, status: 400, error: decoded.error };
        }
        images.push({ base64: decoded.base64, mimeType: decoded.mimeType, role: 'receipt' });
    }
    if (input.request.odometerImageBase64?.trim()) {
        const decoded = decodeFuelOcrImage(input.request.odometerImageBase64, input.request.odometerMimeType);
        if ('error' in decoded) {
            return { ok: false, status: 400, error: decoded.error };
        }
        images.push({ base64: decoded.base64, mimeType: decoded.mimeType, role: 'odometer' });
    }

    const prompt = buildFuelOcrPrompt({
        hasReceipt: images.some((image) => image.role === 'receipt'),
        hasOdometer: images.some((image) => image.role === 'odometer'),
    });

    const gemini = await geminiGenerateFuelOcrJson({
        apiKey,
        model: primaryGeminiOcrModel(env),
        prompt,
        images,
        fetchFn: input.fetchFn,
    });
    if (!gemini.ok) {
        return { ok: false, status: 502, error: gemini.message };
    }

    const parsed = parseFuelOcrJsonText(gemini.text);
    if (!parsed) {
        return { ok: false, status: 502, error: 'Gemini OCR returned JSON that could not be parsed.' };
    }
    return { ok: true, result: parsed, model: gemini.model };
}

export type FuelOcrActor = {
    userId: string;
    tenantId: string;
};

export function resolveFuelOcrActorFromAccount(
    userId: string,
    account: Pick<LoadedAccount, 'role' | 'tenant'>,
): FuelOcrActor | null {
    if (account.role !== 'platform_super_admin' && account.tenant == null) {
        return null;
    }
    return { userId, tenantId: account.tenant?.id ?? 'platform' };
}

export type FuelOcrGate =
    | { actor: FuelOcrActor; response: null }
    | { actor: null; response: Response };

export async function handleFuelOcrJsonRequest(input: {
    body: unknown;
    gate: FuelOcrGate;
    env?: FuelOcrEnv;
    fetchFn?: typeof fetch;
}): Promise<Response> {
    if (input.gate.response) {
        return input.gate.response;
    }

    const parsedBody = fuelOcrRequestSchema.safeParse(input.body);
    if (!parsedBody.success) {
        const message = parsedBody.error.issues[0]?.message ?? 'Invalid fuel OCR request.';
        return Response.json({ error: message }, { status: 400 });
    }

    const outcome = await runFuelOcr({ request: parsedBody.data, env: input.env, fetchFn: input.fetchFn });
    if (!outcome.ok) {
        return Response.json({ error: outcome.error }, { status: outcome.status });
    }

    return Response.json(outcome.result, { status: 200, headers: { 'cache-control': 'no-store' } });
}

export async function resolveFuelOcrGate(request: Request): Promise<FuelOcrGate> {
    const env = getSupabaseEnv();
    if (!env) {
        return { actor: null, response: Response.json({ error: 'Fuel receipt OCR is not available yet.' }, { status: 503 }) };
    }

    const bearer = readBearerToken(request);

    try {
        if (bearer) {
            const supabase = createSupabaseJwtClient(env.url, env.anonKey, {
                global: { headers: { Authorization: `Bearer ${bearer}` } },
                auth: { persistSession: false, autoRefreshToken: false },
            });
            const verified = await supabase.auth.getUser(bearer);
            if (!verified.error && verified.data.user) {
                const account = await loadAccount(supabase, verified.data.user);
                const actor = resolveFuelOcrActorFromAccount(verified.data.user.id, account);
                if (!actor) {
                    return { actor: null, response: Response.json({ error: 'No active workspace membership.' }, { status: 403 }) };
                }
                return { actor, response: null };
            }
        } else {
            const supabase = createClient();
            const verified = await supabase.auth.getUser();
            if (!verified.error && verified.data.user) {
                const account = await loadAccount(supabase, verified.data.user);
                const actor = resolveFuelOcrActorFromAccount(verified.data.user.id, account);
                if (!actor) {
                    return { actor: null, response: Response.json({ error: 'No active workspace membership.' }, { status: 403 }) };
                }
                return { actor, response: null };
            }
        }
    } catch (error) {
        if (error instanceof SupabaseNotConfiguredError) {
            return { actor: null, response: Response.json({ error: 'Fuel receipt OCR is not available yet.' }, { status: 503 }) };
        }
        throw error;
    }

    return { actor: null, response: Response.json({ error: 'Sign in to continue.' }, { status: 401 }) };
}