'use client';

import { EMAIL_CONFIRMED_QUERY, EMAIL_CONFIRMED_QUERY_VALUE } from '@/lib/auth/onboarding-resume';
import { toast } from '@/lib/ui/toast';
import { useTranslation } from '@/components/i18n/use-translation';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** Shows a one-time success toast when landing from email confirmation. */
export default function EmailConfirmedToast() {
    const searchParams = useSearchParams();
    const { t } = useTranslation();
    const shown = useRef(false);

    useEffect(() => {
        if (shown.current) {
            return;
        }
        if (searchParams.get(EMAIL_CONFIRMED_QUERY) !== EMAIL_CONFIRMED_QUERY_VALUE) {
            return;
        }
        shown.current = true;
        toast.success(t('email_confirmed_toast'));
    }, [searchParams, t]);

    return null;
}