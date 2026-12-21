import { loadAccount } from '@/lib/auth/account';
import { readBearerToken } from '@/lib/api/v1-guard';
import { type FuelOcrGate, handleFuelOcrJsonRequest } from '@/lib/fuel-ocr';
import { getSupabaseEnv, SupabaseNotConfiguredError } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { createClient as createSupabaseJwtClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function readJson(request: Request): Promise<unknown> {
    try {
        return await request.json();
    } catch {
        return null;
    }
}

export async function resolveFuelOcrGate(request: Request): Promise<FuelOcrGate> {
    const env = getSupabaseEnv();
    if (!env) {
        return { actor: null, response: Response.json({ error: 'Fuel receipt OCR is not available yet.' }, { status: 503 }) };
    }

    const bearer = readBearerToken(request);

    try {
        if (bearer) {
            const supabase = createSupabaseJwtClient(env.url, env.anonKey);
            const verified = await supabase.auth.getUser(bearer);
            if (!verified.error && verified.data.user) {
                const account = await loadAccount(supabase, verified.data.user);
                if (!account.tenant) {
                    return { actor: null, response: Response.json({ error: 'No active workspace membership.' }, { status: 403 }) };
                }
                return { actor: { userId: verified.data.user.id, tenantId: account.tenant.id }, response: null };
            }
        } else {
            const supabase = createClient();
            const verified = await supabase.auth.getUser();
            if (!verified.error && verified.data.user) {
                const account = await loadAccount(supabase, verified.data.user);
                if (!account.tenant) {
                    return { actor: null, response: Response.json({ error: 'No active workspace membership.' }, { status: 403 }) };
                }
                return { actor: { userId: verified.data.user.id, tenantId: account.tenant.id }, response: null };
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

export async function POST(request: Request) {
    const gate = await resolveFuelOcrGate(request);
    return handleFuelOcrJsonRequest({ body: await readJson(request), gate });
}