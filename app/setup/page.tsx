import SetupNotice from '@/components/auth/setup-notice';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: 'Setup',
};

const SetupPage = () => {
    if (getSupabaseEnv()) {
        redirect('/');
    }

    return <SetupNotice />;
};

export default SetupPage;
