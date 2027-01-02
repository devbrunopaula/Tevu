import ConfirmEmailLayout from '@/components/auth/confirm-email-layout';
import { isEmailConfirmRedirectParam } from '@/lib/auth/confirm-email-auto-redirect';
import { SIGNUP_CONFIRM_ERROR_EXPIRED } from '@/lib/auth/onboarding-resume';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export function generateMetadata(): Metadata {
    const { t } = getTranslation();
    return { title: t('confirm_email_title') };
}

function singleParam(value: string | string[] | undefined) {
    return typeof value === 'string' ? value : '';
}

const ConfirmEmailPage = ({
    searchParams,
}: {
    searchParams: { email?: string | string[]; confirmed?: string | string[]; error?: string | string[] };
}) => {
    const error = singleParam(searchParams.error);
    return (
        <ConfirmEmailLayout
            email={singleParam(searchParams.email)}
            confirmed={isEmailConfirmRedirectParam(singleParam(searchParams.confirmed))}
            expiredLink={error === SIGNUP_CONFIRM_ERROR_EXPIRED}
        />
    );
};

export default ConfirmEmailPage;