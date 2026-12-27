import AuthCover, { AuthFooterLink } from '@/components/auth/auth-cover';
import ResetPasswordForm from '@/components/auth/reset-password-form';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export function generateMetadata(): Metadata {
    const { t } = getTranslation();
    return { title: t('reset_password_title') };
}

const ResetPasswordPage = () => {
    return (
        <AuthCover
            titleKey="reset_password_title"
            subtitleKey="reset_password_subtitle"
            illustration="/assets/images/auth/reset-password.svg"
            illustrationAlt=""
            watermark="panel"
            footer={<AuthFooterLink linkKey="back_to_sign_in" href="/auth/login" />}
        >
            <ResetPasswordForm />
        </AuthCover>
    );
};

export default ResetPasswordPage;
