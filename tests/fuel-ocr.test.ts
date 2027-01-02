import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decideAccess, isPublicPath } from '../lib/auth/access';
import {
    buildFuelOcrPrompt,
    decodeFuelOcrImage,
    FUEL_OCR_MAX_IMAGE_BYTES,
    fuelOcrRequestSchema,
    geminiGenerateFuelOcrJson,
    handleFuelOcrJsonRequest,
    normalizeFuelOcrResult,
    parseFuelOcrJsonText,
    parseGeminiGenerateContentPayload,
    readGeminiApiKey,
    resolveFuelOcrActorFromAccount,
    resolveFuelOcrGate,
    runFuelOcr,
    stripBase64DataUrl,
} from '../lib/fuel-ocr';

const tinyPngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]).toString('base64');

test('middleware allows unauthenticated access so the route can enforce Bearer JWT auth', () => {
    assert.equal(isPublicPath('/api/fuel/ocr'), true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/fuel/ocr' }).allow, true);
    assert.match(readFileSync('middleware.ts', 'utf8'), /decideAccess/);
});

test('strips whitespace and data URLs from base64 payloads', () => {
    assert.equal(stripBase64DataUrl(`  data:image/png;base64,${tinyPngBase64}  `), tinyPngBase64);
    assert.equal(stripBase64DataUrl(`data:image/jpeg;base64,abc`), 'abc');
});

test('decodeFuelOcrImage enforces mime type and size limits', () => {
    const ok = decodeFuelOcrImage(tinyPngBase64, 'image/png');
    assert.ok(!('error' in ok));
    assert.equal(ok.mimeType, 'image/png');

    const dataUrl = decodeFuelOcrImage(`data:image/webp;base64,${tinyPngBase64}`, 'image/webp');
    assert.ok(!('error' in dataUrl));

    const badMime = decodeFuelOcrImage(tinyPngBase64, 'image/gif');
    assert.ok('error' in badMime);
    assert.match(badMime.error, /Unsupported image type/);

    const oversized = Buffer.alloc(FUEL_OCR_MAX_IMAGE_BYTES + 1, 1).toString('base64');
    const tooBig = decodeFuelOcrImage(oversized, 'image/jpeg');
    assert.ok('error' in tooBig);
    assert.match(tooBig.error, /at most/);
});

test('fuelOcrRequestSchema requires at least one image field', () => {
    const missing = fuelOcrRequestSchema.safeParse({});
    assert.equal(missing.success, false);

    const receiptOnly = fuelOcrRequestSchema.safeParse({ receiptImageBase64: tinyPngBase64 });
    assert.equal(receiptOnly.success, true);

    const odometerOnly = fuelOcrRequestSchema.safeParse({ odometerImageBase64: tinyPngBase64 });
    assert.equal(odometerOnly.success, true);
});

test('fuelOcrRequestSchema accepts camelCase and snake_case mobile payload keys', () => {
    const snake = fuelOcrRequestSchema.safeParse({
        receipt_image_base64: tinyPngBase64,
        receipt_mime_type: 'image/png',
        odometer_image_base64: tinyPngBase64,
        odometer_mime_type: 'image/webp',
    });
    assert.equal(snake.success, true);
    if (snake.success) {
        assert.equal(snake.data.receiptImageBase64, tinyPngBase64);
        assert.equal(snake.data.receiptMimeType, 'image/png');
        assert.equal(snake.data.odometerImageBase64, tinyPngBase64);
        assert.equal(snake.data.odometerMimeType, 'image/webp');
    }

    const camel = fuelOcrRequestSchema.safeParse({
        receiptImageBase64: tinyPngBase64,
        receiptMimeType: 'image/jpeg',
    });
    assert.equal(camel.success, true);
});

test('resolveFuelOcrActorFromAccount allows tenants and platform super admins', () => {
    const tenantActor = resolveFuelOcrActorFromAccount('user-1', {
        role: 'tenant_owner',
        tenant: { id: 'tenant-abc', name: 'ABC', slug: 'abc' },
    });
    assert.deepEqual(tenantActor, { userId: 'user-1', tenantId: 'tenant-abc' });

    const adminActor = resolveFuelOcrActorFromAccount('admin-1', {
        role: 'platform_super_admin',
        tenant: null,
    });
    assert.deepEqual(adminActor, { userId: 'admin-1', tenantId: 'platform' });

    const unassigned = resolveFuelOcrActorFromAccount('user-2', { role: 'unassigned', tenant: null });
    assert.equal(unassigned, null);
});

test('resolveFuelOcrGate wires Bearer JWT into the Supabase client for RLS', () => {
    const source = readFileSync('lib/fuel-ocr.ts', 'utf8');
    assert.match(source, /createSupabaseJwtClient\(env\.url, env\.anonKey,\s*\{/);
    assert.match(source, /global:\s*\{\s*headers:\s*\{\s*Authorization:\s*`Bearer \$\{bearer\}`/);
    assert.match(source, /persistSession:\s*false/);
    assert.match(source, /autoRefreshToken:\s*false/);
});

test('normalizeFuelOcrResult coerces enums, cents, jurisdiction, and odometer', () => {
    const normalized = normalizeFuelOcrResult({
        vendor: "Love's Travel Stop #410",
        purchased_at: '2026-10-24',
        station_city: 'Orangeburg',
        jurisdiction: 'sc',
        station_address: '3205 Five Chop Rd.',
        fuel_type: 'ULSD',
        gallons: '91.657',
        pump_price_per_gallon: '4.499',
        carrier_discount_price_per_gallon: '4.199',
        discount_cents: '30',
        total_cents: 41236.9,
        diesel_total_cents: null,
        def_gallons: null,
        def_price_per_gallon: null,
        def_total_cents: null,
        payment_method: 'COMDATA',
        receipt_number: '99075609',
        invoice_number: '',
        auth_code: '753418',
        odometer: '451278',
        confidence: 'HIGH',
        notes: 'thermal blur on total',
    });

    assert.equal(normalized.vendor, "Love's Travel Stop #410");
    assert.equal(normalized.station_address, '3205 Five Chop Rd.');
    assert.equal(normalized.jurisdiction, 'SC');
    assert.equal(normalized.fuel_type, 'diesel');
    assert.equal(normalized.total_cents, 41237);
    assert.equal(normalized.discount_cents, 30);
    assert.equal(normalized.odometer, 451278);
    assert.equal(normalized.invoice_number, null);
    assert.equal(normalized.confidence, 'high');
    assert.equal(normalized.diesel_total_cents, null);
    assert.equal(normalized.def_price_per_gallon, null);
});

test('normalizeFuelOcrResult extracts combined diesel and DEF on one truck-stop receipt', () => {
    const normalized = normalizeFuelOcrResult({
        vendor: 'TA Travel Center',
        purchased_at: '2026-12-15',
        station_city: 'Amarillo',
        jurisdiction: 'TX',
        station_address: '7000 E. Interstate 40',
        fuel_type: 'diesel',
        gallons: 91.657,
        pump_price_per_gallon: 4.499,
        carrier_discount_price_per_gallon: null,
        discount_cents: null,
        total_cents: 46699,
        diesel_total_cents: 41236,
        def_gallons: 12.5,
        def_price_per_gallon: 4.37,
        def_total_cents: 5463,
        payment_method: 'COMDATA',
        receipt_number: '12345',
        invoice_number: null,
        auth_code: null,
        odometer: null,
        confidence: 'high',
        notes: 'diesel and bulk DEF on same receipt',
    });

    assert.equal(normalized.fuel_type, 'diesel');
    assert.equal(normalized.gallons, 91.657);
    assert.equal(normalized.pump_price_per_gallon, 4.499);
    assert.equal(normalized.diesel_total_cents, 41236);
    assert.equal(normalized.def_gallons, 12.5);
    assert.equal(normalized.def_price_per_gallon, 4.37);
    assert.equal(normalized.def_total_cents, 5463);
    assert.equal(normalized.total_cents, 46699);
    assert.notEqual(normalized.gallons, normalized.def_gallons);
    assert.equal(normalized.vendor, 'TA Travel Center');
    assert.equal(normalized.station_address, '7000 E. Interstate 40');
});

test('normalizeFuelOcrResult treats diesel and DEF line subtotals as a combined receipt', () => {
    const normalized = normalizeFuelOcrResult({
        fuel_type: 'diesel',
        gallons: 91.657,
        pump_price_per_gallon: 4.499,
        total_cents: 46699,
        diesel_total_cents: 41236,
        def_total_cents: 5463,
        confidence: 'high',
    });
    assert.equal(normalized.fuel_type, 'diesel');
    assert.equal(normalized.diesel_total_cents, 41236);
    assert.equal(normalized.def_total_cents, 5463);
    assert.equal(normalized.def_gallons, null);
});

test('normalizeFuelOcrResult rejects Pilot Price/Gal placeholder and derives diesel unit price', () => {
    const normalized = normalizeFuelOcrResult({
        vendor: 'Pilot Travel Center #735',
        fuel_type: 'diesel',
        gallons: 51.463,
        pump_price_per_gallon: 0,
        total_cents: 26447,
        station_address: '7112 I-10 W',
        confidence: 'high',
    });
    assert.equal(normalized.pump_price_per_gallon?.toFixed(3), '5.139');
    assert.notEqual(normalized.pump_price_per_gallon, 0);
});

test('normalizeFuelOcrResult derives missing DEF fields on combined receipts', () => {
    const fromPlaceholderPrice = normalizeFuelOcrResult({
        fuel_type: 'diesel',
        gallons: 100,
        pump_price_per_gallon: 4,
        diesel_total_cents: 40000,
        def_gallons: 10,
        def_price_per_gallon: 0,
        def_total_cents: 4370,
        total_cents: 44370,
        confidence: 'medium',
    });
    assert.equal(fromPlaceholderPrice.def_price_per_gallon, 4.37);

    const fromMissingGallons = normalizeFuelOcrResult({
        fuel_type: 'diesel',
        gallons: 100,
        pump_price_per_gallon: 4,
        diesel_total_cents: 40000,
        def_price_per_gallon: 4.37,
        def_total_cents: 4370,
        total_cents: 44370,
        confidence: 'medium',
    });
    assert.equal(fromMissingGallons.def_gallons, 10);
});

test('normalizeFuelOcrResult keeps diesel-only and DEF-only receipts backward compatible', () => {
    const dieselOnly = normalizeFuelOcrResult({
        fuel_type: 'diesel',
        gallons: 50,
        pump_price_per_gallon: 3.99,
        total_cents: 19950,
        confidence: 'high',
    });
    assert.equal(dieselOnly.fuel_type, 'diesel');
    assert.equal(dieselOnly.gallons, 50);
    assert.equal(dieselOnly.diesel_total_cents, null);
    assert.equal(dieselOnly.def_gallons, null);
    assert.equal(dieselOnly.def_price_per_gallon, null);
    assert.equal(dieselOnly.def_total_cents, null);

    const defOnly = normalizeFuelOcrResult({
        fuel_type: 'def',
        gallons: 8.2,
        pump_price_per_gallon: 4.1,
        total_cents: 3362,
        def_gallons: 8.2,
        def_price_per_gallon: 4.1,
        def_total_cents: 3362,
        confidence: 'medium',
    });
    assert.equal(defOnly.fuel_type, 'def');
    assert.equal(defOnly.gallons, 8.2);
    assert.equal(defOnly.diesel_total_cents, null);
    assert.equal(defOnly.def_gallons, null);
    assert.equal(defOnly.def_price_per_gallon, null);
    assert.equal(defOnly.def_total_cents, null);
});

test('buildFuelOcrPrompt instructs Gemini to separate diesel and DEF product lines', () => {
    const prompt = buildFuelOcrPrompt({ hasReceipt: true, hasOdometer: false });
    assert.match(prompt, /DEF|Diesel Exhaust Fluid/i);
    assert.match(prompt, /BULK DEF|TRK DEF|TRKDEF/i);
    assert.match(prompt, /diesel_total_cents/);
    assert.match(prompt, /def_price_per_gallon/);
    assert.match(prompt, /never add DEF gallons into gallons/i);
    assert.match(prompt, /TA, Petro, Pilot/i);
    assert.match(prompt, /full printed travel-center/i);
    assert.match(prompt, /Do not shorten to a bare brand/i);
    assert.match(prompt, /station_address/);
    assert.match(prompt, /7112 I-10 W/);
    assert.match(prompt, /Price\/Gal: \$0\.000/i);
    assert.match(prompt, /Never return 0 for pump_price_per_gallon/i);
});

test('parseFuelOcrJsonText accepts raw JSON and fenced blocks', () => {
    const raw = parseFuelOcrJsonText(
        JSON.stringify({
            vendor: 'Pilot Travel Center #735',
            purchased_at: null,
            station_city: null,
            jurisdiction: null,
            station_address: null,
            fuel_type: 'diesel',
            gallons: 10,
            pump_price_per_gallon: null,
            carrier_discount_price_per_gallon: null,
            discount_cents: null,
            total_cents: 1000,
            diesel_total_cents: null,
            def_gallons: null,
            def_price_per_gallon: null,
            def_total_cents: null,
            payment_method: null,
            receipt_number: null,
            invoice_number: null,
            auth_code: null,
            odometer: null,
            confidence: 'medium',
            notes: null,
        }),
    );
    assert.ok(raw);
    assert.equal(raw.vendor, 'Pilot Travel Center #735');

    const fenced = parseFuelOcrJsonText('```json\n' + JSON.stringify({ fuel_type: 'def', confidence: 'low' }) + '\n```');
    assert.ok(fenced);
    assert.equal(fenced.fuel_type, 'def');
});

test('parseGeminiGenerateContentPayload reads candidate text parts', () => {
    const text = parseGeminiGenerateContentPayload({
        candidates: [
            {
                content: {
                    parts: [{ text: '{"vendor":"TA"' }, { text: ',"confidence":"high"}' }],
                },
            },
        ],
    });
    assert.equal(text, '{"vendor":"TA"\n,"confidence":"high"}');
});

test('geminiGenerateFuelOcrJson falls back to flash-lite on HTTP 429', async () => {
    const calls: string[] = [];
    const fetchFn = async (url: string | URL | Request) => {
        const target = String(url);
        calls.push(target);
        if (target.includes('gemini-3.5-flash-lite')) {
            return new Response(
                JSON.stringify({
                    candidates: [{ content: { parts: [{ text: JSON.stringify({ fuel_type: 'diesel', confidence: 'high' }) }] } }],
                }),
                { status: 200, headers: { 'content-type': 'application/json' } },
            );
        }
        return new Response(JSON.stringify({ error: { message: 'rate limited' } }), { status: 429 });
    };

    const result = await geminiGenerateFuelOcrJson({
        apiKey: 'test-key',
        model: 'gemini-2.5-flash',
        prompt: buildFuelOcrPrompt({ hasReceipt: true, hasOdometer: false }),
        images: [{ role: 'receipt', mimeType: 'image/png', base64: tinyPngBase64 }],
        fetchFn,
    });

    assert.equal(result.ok, true);
    assert.equal(calls.length, 2);
    assert.match(calls[0], /gemini-2.5-flash:/);
    assert.match(calls[1], /gemini-3.5-flash-lite:/);
});

test('runFuelOcr returns 503 when GEMINI_API_KEY is missing', async () => {
    const outcome = await runFuelOcr({
        request: { receiptImageBase64: tinyPngBase64, receiptMimeType: 'image/png', odometerMimeType: 'image/jpeg' },
        env: {},
    });
    assert.equal(outcome.ok, false);
    if (!outcome.ok) {
        assert.equal(outcome.status, 503);
        assert.equal(outcome.error, 'Fuel receipt OCR is not configured yet.');
    }
});

test('runFuelOcr supports odometer-only requests', async () => {
    const fetchFn = async () =>
        new Response(
            JSON.stringify({
                candidates: [
                    {
                        content: {
                            parts: [
                                {
                                    text: JSON.stringify({
                                        vendor: null,
                                        purchased_at: null,
                                        station_city: null,
                                        jurisdiction: null,
                                        station_address: null,
                                        fuel_type: 'other',
                                        gallons: null,
                                        pump_price_per_gallon: null,
                                        carrier_discount_price_per_gallon: null,
                                        discount_cents: null,
                                        total_cents: null,
                                        diesel_total_cents: null,
                                        def_gallons: null,
                                        def_price_per_gallon: null,
                                        def_total_cents: null,
                                        payment_method: null,
                                        receipt_number: null,
                                        invoice_number: null,
                                        auth_code: null,
                                        odometer: 512344,
                                        confidence: 'high',
                                        notes: 'dashboard photo',
                                    }),
                                },
                            ],
                        },
                    },
                ],
            }),
            { status: 200 },
        );

    const outcome = await runFuelOcr({
        request: { odometerImageBase64: tinyPngBase64, receiptMimeType: 'image/jpeg', odometerMimeType: 'image/png' },
        env: { GEMINI_API_KEY: 'unit-test' },
        fetchFn,
    });

    assert.equal(outcome.ok, true);
    if (outcome.ok) {
        assert.equal(outcome.result.odometer, 512344);
        assert.equal(outcome.result.notes, 'dashboard photo');
    }
});

test('handleFuelOcrJsonRequest rejects unauthenticated callers', async () => {
    const response = await handleFuelOcrJsonRequest({
        body: { receiptImageBase64: tinyPngBase64 },
        gate: { actor: null, response: Response.json({ error: 'Sign in to continue.' }, { status: 401 }) },
    });
    assert.equal(response.status, 401);
    const payload = (await response.json()) as { error: string };
    assert.equal(payload.error, 'Sign in to continue.');
});

test('resolveFuelOcrGate rejects bearer requests without a configured Supabase env', async () => {
    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    try {
        const gate = await resolveFuelOcrGate(
            new Request('http://localhost/api/fuel/ocr', {
                method: 'POST',
                headers: { authorization: 'Bearer fake-token' },
            }),
        );
        assert.ok(gate.response);
        assert.equal(gate.response.status, 503);
    } finally {
        if (originalUrl) {
            process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        }
        if (originalKey) {
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
        }
    }
});

test('readGeminiApiKey ignores blank values', () => {
    assert.equal(readGeminiApiKey({ GEMINI_API_KEY: '   ' }), null);
    assert.equal(readGeminiApiKey({ GEMINI_API_KEY: 'secret' }), 'secret');
});