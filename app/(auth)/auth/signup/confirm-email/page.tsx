import ConfirmEmailLayout from '@/components/auth/confirm-email-layout';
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

const ConfirmEmailPage = ({ searchParams }: { searchParams: { email?: string | string[] } }) => {
    return <ConfirmEmailLayout email={singleParam(searchParams.email)} />;
};

export default ConfirmEmailPage;