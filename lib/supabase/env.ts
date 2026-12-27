export class SupabaseNotConfiguredError extends Error {
    constructor() {
        super('Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.');
        this.name = 'SupabaseNotConfiguredError';
    }
}

export function getSupabaseEnv(): { url: string; anonKey: string } | null {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
    if (!url || !anonKey) {
        return null;
    }

    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            return null;
        }
    } catch {
        return null;
    }

    return { url, anonKey };
}
