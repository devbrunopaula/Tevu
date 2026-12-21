'use client';

import {
    contentTypeFromFileName,
    isOwnAvatarPath,
    preferencePatch,
    profilePayload,
    savedPreferenceMatches,
    savedProfileMatches,
    SIGNED_AVATAR_SECONDS,
    validateAvatarUpload,
    AVATAR_BUCKET,
    type PreferenceRowUpdate,
    type PreferenceSettings,
    type ProfileRowUpdate,
    type ProfileSettings,
} from '@/lib/account/settings';
import { publishAvatarUpdated } from '@/lib/account/avatar-sync';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

type SaveResult = { ok: true } | { ok: false; error: string };

async function ownUserId(): Promise<{ id: string } | { error: string }> {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { error: 'Account storage is not configured.' };
    }
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
        return { error: 'Sign in again to save these settings.' };
    }
    return { id: data.user.id };
}

export async function saveAccountProfile(input: ProfileSettings): Promise<SaveResult> {
    const parsed = profilePayload(input);
    if (!parsed.ok) {
        return parsed;
    }
    const user = await ownUserId();
    if ('error' in user) {
        return { ok: false, error: user.error };
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { ok: false, error: 'Account storage is not configured.' };
    }
    const { data, error } = await supabase
        .from('user_profiles')
        .update(parsed.value)
        .eq('id', user.id)
        .select('full_name, display_name, phone, address, location, city, zip_code, country, company_name, unit_number, trailer_number')
        .maybeSingle();
    if (error) {
        const message = error.message?.trim();
        return { ok: false, error: message || 'Could not save your profile.' };
    }
    if (!savedProfileMatches(parsed.value, data as Partial<ProfileRowUpdate> | null)) {
        return { ok: false, error: 'Could not save your profile. The database did not store this change.' };
    }
    return { ok: true };
}

export async function saveAccountPreferences(input: Partial<PreferenceSettings>): Promise<SaveResult> {
    const parsed = preferencePatch(input);
    if (!parsed.ok) {
        return parsed;
    }
    if (Object.keys(parsed.value).length === 0) {
        return { ok: true };
    }
    const user = await ownUserId();
    if ('error' in user) {
        return { ok: false, error: user.error };
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { ok: false, error: 'Account storage is not configured.' };
    }
    const { data, error } = await supabase
        .from('user_profiles')
        .update(parsed.value)
        .eq('id', user.id)
        .select('theme, language, hide_left_nav, email_notifications, settlement_alerts, compliance_reminders, maintenance_reminders, navigation_position, layout_style, direction, navbar_type, router_transition, sidebar_idle_seconds')
        .maybeSingle();
    if (error) {
        const message = error.message?.trim();
        return { ok: false, error: message || 'Could not save your preferences.' };
    }
    if (!savedPreferenceMatches(parsed.value, data as Partial<PreferenceRowUpdate> | null)) {
        return { ok: false, error: 'Could not save your preferences. The database did not store this change.' };
    }
    return { ok: true };
}

export async function saveHideLeftNav(hidden: boolean): Promise<SaveResult> {
    return saveAccountPreferences({ hideLeftNav: hidden });
}

export async function uploadAccountAvatar(file: File, previousPath: string | null): Promise<{ ok: true; path: string; avatarUrl: string } | { ok: false; error: string }> {
    const user = await ownUserId();
    if ('error' in user) {
        return { ok: false, error: user.error };
    }
    const contentType = file.type || contentTypeFromFileName(file.name) || '';
    const parsed = validateAvatarUpload({ userId: user.id, contentType, size: file.size });
    if (!parsed.ok) {
        return parsed;
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { ok: false, error: 'Account storage is not configured.' };
    }

    const { error: uploadError } = await supabase.storage.from(AVATAR_BUCKET).upload(parsed.value.path, file, {
        upsert: true,
        contentType: parsed.value.contentType,
        cacheControl: '0',
    });
    if (uploadError) {
        return { ok: false, error: 'Could not upload the photo.' };
    }

    const { error: updateError } = await supabase.from('user_profiles').update({ avatar_path: parsed.value.path }).eq('id', user.id);
    if (updateError) {
        return { ok: false, error: 'Could not save the photo.' };
    }

    if (previousPath && previousPath !== parsed.value.path && isOwnAvatarPath(user.id, previousPath)) {
        await supabase.storage.from(AVATAR_BUCKET).remove([previousPath]);
    }

    const { data, error: signError } = await supabase.storage.from(AVATAR_BUCKET).createSignedUrl(parsed.value.path, SIGNED_AVATAR_SECONDS);
    if (signError || !data?.signedUrl) {
        return { ok: false, error: 'The photo was saved, but the preview could not be refreshed.' };
    }
    const avatarUrl = publishAvatarUpdated(data.signedUrl);
    if (!avatarUrl) {
        return { ok: false, error: 'The photo was saved, but the preview could not be refreshed.' };
    }
    return { ok: true, path: parsed.value.path, avatarUrl };
}

export async function removeAccountAvatar(currentPath: string | null): Promise<{ ok: true; path: null; avatarUrl: null } | { ok: false; error: string }> {
    const user = await ownUserId();
    if ('error' in user) {
        return { ok: false, error: user.error };
    }
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { ok: false, error: 'Account storage is not configured.' };
    }
    const { error: updateError } = await supabase.from('user_profiles').update({ avatar_path: null }).eq('id', user.id);
    if (updateError) {
        return { ok: false, error: 'Could not remove the photo.' };
    }
    if (isOwnAvatarPath(user.id, currentPath)) {
        await supabase.storage.from(AVATAR_BUCKET).remove([currentPath]);
    }
    publishAvatarUpdated(null);
    return { ok: true, path: null, avatarUrl: null };
}
