'use client';

import {
    parseLoadsColumnWidthsProfile,
    patchLoadsColumnWidthsProfile,
    type LoadsColumnWidthsProfile,
} from '@/lib/account/loads-column-widths';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import type { LayoutWidthBucket } from '@/lib/table/column-width-persistence';

type SaveResult = { ok: true } | { ok: false; error: string };

async function ownUserId(): Promise<{ id: string } | { error: string }> {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { error: 'Account storage is not configured.' };
    }
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
        return { error: 'Sign in again to save column widths.' };
    }
    return { id: data.user.id };
}

export async function fetchLoadsColumnWidthsProfile(): Promise<LoadsColumnWidthsProfile | null> {
    const user = await ownUserId();
    if ('error' in user) {
        return null;
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return null;
    }
    const { data, error } = await supabase.from('user_profiles').select('loads_column_widths').eq('id', user.id).maybeSingle();
    if (error) {
        return null;
    }
    return parseLoadsColumnWidthsProfile((data as { loads_column_widths?: unknown } | null)?.loads_column_widths ?? null);
}

export async function saveLoadsColumnWidthsForBucket(
    tenantId: string,
    bucket: LayoutWidthBucket,
    overrides: Record<string, number> | null,
): Promise<SaveResult> {
    const user = await ownUserId();
    if ('error' in user) {
        return { ok: false, error: user.error };
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { ok: false, error: 'Account storage is not configured.' };
    }
    const { data: current, error: readError } = await supabase.from('user_profiles').select('loads_column_widths').eq('id', user.id).maybeSingle();
    if (readError) {
        return { ok: false, error: readError.message || 'Could not load column width preferences.' };
    }
    const parsed = parseLoadsColumnWidthsProfile((current as { loads_column_widths?: unknown } | null)?.loads_column_widths ?? null);
    const next = patchLoadsColumnWidthsProfile(parsed, tenantId, bucket, overrides);
    const payload = Object.keys(next.byTenant).length === 0 ? {} : next;
    const { error: writeError } = await supabase.from('user_profiles').update({ loads_column_widths: payload }).eq('id', user.id);
    if (writeError) {
        return { ok: false, error: writeError.message || 'Could not save column widths.' };
    }
    return { ok: true };
}