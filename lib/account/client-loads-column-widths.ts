'use client';

import {
    emptyProfilePayload,
    parseLoadsTablePreferencesProfile,
    patchLoadsColumnWidthsProfile,
    patchLoadsHiddenColumnsProfile,
    type LoadsTablePreferencesProfile,
} from '@/lib/account/loads-column-widths';
import type { LoadsToggleableColumnId } from '@/lib/loads/column-visibility';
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
        return { error: 'Sign in again to save column preferences.' };
    }
    return { id: data.user.id };
}

async function fetchProfileRow(): Promise<{ profile: LoadsTablePreferencesProfile | null; error: string | null }> {
    const user = await ownUserId();
    if ('error' in user) {
        return { profile: null, error: user.error };
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { profile: null, error: 'Account storage is not configured.' };
    }
    const { data, error } = await supabase.from('user_profiles').select('loads_column_widths').eq('id', user.id).maybeSingle();
    if (error) {
        return { profile: null, error: error.message || 'Could not load column preferences.' };
    }
    return {
        profile: parseLoadsTablePreferencesProfile((data as { loads_column_widths?: unknown } | null)?.loads_column_widths ?? null),
        error: null,
    };
}

async function writeProfile(profile: LoadsTablePreferencesProfile): Promise<SaveResult> {
    const user = await ownUserId();
    if ('error' in user) {
        return { ok: false, error: user.error };
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { ok: false, error: 'Account storage is not configured.' };
    }
    const payload = emptyProfilePayload(profile);
    const { error: writeError } = await supabase.from('user_profiles').update({ loads_column_widths: payload }).eq('id', user.id);
    if (writeError) {
        return { ok: false, error: writeError.message || 'Could not save column preferences.' };
    }
    return { ok: true };
}

export async function fetchLoadsColumnWidthsProfile(): Promise<LoadsTablePreferencesProfile | null> {
    const row = await fetchProfileRow();
    return row.profile;
}

export async function saveLoadsColumnWidthsForBucket(
    tenantId: string,
    bucket: LayoutWidthBucket,
    overrides: Record<string, number> | null,
): Promise<SaveResult> {
    const row = await fetchProfileRow();
    if (row.error && !row.profile) {
        return { ok: false, error: row.error };
    }
    const next = patchLoadsColumnWidthsProfile(row.profile, tenantId, bucket, overrides);
    return writeProfile(next);
}

export async function saveLoadsHiddenColumns(tenantId: string, hiddenColumns: LoadsToggleableColumnId[] | null): Promise<SaveResult> {
    const row = await fetchProfileRow();
    if (row.error && !row.profile) {
        return { ok: false, error: row.error };
    }
    const next = patchLoadsHiddenColumnsProfile(row.profile, tenantId, hiddenColumns);
    return writeProfile(next);
}