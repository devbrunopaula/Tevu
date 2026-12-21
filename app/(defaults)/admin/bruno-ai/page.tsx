import BrunoAiScreen from '@/components/admin/bruno-ai-screen';
import { readBrunoAdmin } from '@/lib/assistant/admin';
import { SupabaseBrunoStore } from '@/lib/assistant/store';
import { requireAccess } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Bruno AI Control',
};

export const dynamic = 'force-dynamic';

export default async function BrunoAiAdminPage() {
    await requireAccess('/admin/bruno-ai');
    try {
        const data = await readBrunoAdmin(new SupabaseBrunoStore(createClient()));
        return <BrunoAiScreen initial={data} unavailable={null} />;
    } catch {
        return <BrunoAiScreen initial={null} unavailable="Bruno controls are not available yet." />;
    }
}
