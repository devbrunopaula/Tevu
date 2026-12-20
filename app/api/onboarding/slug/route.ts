import { isValidWorkspaceSlug } from '@/lib/onboarding/slug';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
    const url = new URL(request.url);
    const slug = url.searchParams.get('slug')?.trim().toLowerCase() ?? '';
    if (!isValidWorkspaceSlug(slug)) {
        return NextResponse.json({ available: false }, { headers: { 'cache-control': 'no-store' } });
    }
    const supabase = createClient();
    const { data, error } = await supabase.rpc('check_workspace_slug_available', { p_slug: slug });
    if (error) {
        return NextResponse.json({ available: false }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
    return NextResponse.json({ available: data === true }, { headers: { 'cache-control': 'no-store' } });
}