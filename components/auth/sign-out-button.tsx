'use client';

import IconLogout from '@/components/icon/icon-logout';
import { useTranslation } from '@/components/i18n/use-translation';
import { beginManualSignOut } from '@/lib/auth/manual-signout-client';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

type SignOutButtonProps = {
    className?: string;
    iconClassName?: string;
    labelKey?: string;
};

const SignOutButton = ({ className, iconClassName, labelKey = 'sign_out' }: SignOutButtonProps) => {
    const router = useRouter();
    const { t } = useTranslation();
    const [pending, setPending] = useState(false);

    const signOut = async () => {
        setPending(true);
        beginManualSignOut();
        try {
            localStorage.removeItem('theme');
        } catch {
            // Storage can be unavailable. The signed-out pages still follow the device.
        }
        try {
            await fetch('/api/auth/session', { method: 'DELETE', cache: 'no-store' });
        } catch {
            const supabase = createBrowserSupabaseClient();
            if (supabase) {
                await supabase.auth.signOut({ scope: 'local' });
            }
        }
        router.push('/auth/login');
        router.refresh();
    };

    return (
        <button type="button" className={className ?? 'w-full'} onClick={signOut} disabled={pending}>
            <IconLogout className={iconClassName ?? 'h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2'} />
            {pending ? t('signing_out') : t(labelKey)}
        </button>
    );
};

export default SignOutButton;
