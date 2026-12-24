import { canUseDevToolsRole, devToolsContextFromHeaders, isDevToolsEnabled, type DevToolsContext } from '@/lib/dev-tools/env';
import { requireVerifiedEmailApi } from '@/lib/auth/session';
import { loadAccount } from '@/lib/auth/account';
import { createClient } from '@/lib/supabase/server';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';

async function resolveDevToolsRole(supabase: ReturnType<typeof createClient>, userId: string): Promise<string | null> {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user || data.user.id !== userId) {
        return null;
    }
    const account = await loadAccount(supabase, data.user);
    return account.role;
}

export function devToolsForbiddenResponse(): NextResponse {
    return NextResponse.json({ error: 'Dev tools are not available in this environment.' }, { status: 403 });
}

export function devToolsContextFromRequest(request: Request): DevToolsContext {
    return devToolsContextFromHeaders({
        get(name: string) {
            return request.headers.get(name);
        },
    });
}

export async function authorizeDevToolsApi(request: Request): Promise<
    | { ok: true; user: { id: string; email: string }; tenantId: string; supabase: ReturnType<typeof createClient> }
    | { ok: false; response: NextResponse }
> {
    const context = devToolsContextFromRequest(request);
    if (!isDevToolsEnabled(context)) {
        return { ok: false, response: devToolsForbiddenResponse() };
    }

    const gate = await requireVerifiedEmailApi();
    if (gate.response) {
        return { ok: false, response: gate.response as NextResponse };
    }

    const url = new URL(request.url);
    const tenantId = url.searchParams.get('tenantId')?.trim() ?? '';
    if (!tenantId) {
        return { ok: false, response: NextResponse.json({ error: 'Missing workspace.' }, { status: 400 }) };
    }

    const supabase = createClient();
    const role = await resolveDevToolsRole(supabase, gate.user.id);
    if (!canUseDevToolsRole(role)) {
        return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
    }

    const [owner, admin] = await Promise.all([
        supabase.rpc('has_tenant_role', { p_tenant_id: tenantId, p_roles: ['tenant_owner'] }),
        supabase.rpc('is_platform_super_admin'),
    ]);
    if ((owner.error || owner.data !== true) && (admin.error || admin.data !== true)) {
        return { ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
    }

    return { ok: true, user: gate.user, tenantId, supabase };
}

export function devToolsEnabledForPage(): boolean {
    return isDevToolsEnabled(devToolsContextFromHeaders(headers()));
}