import AuthCover from '@/components/auth/auth-cover';
import ResetPasswordForm from '@/components/auth/reset-password-form';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Reset password',
};

const ResetPasswordPage = () => {
    return (
        <AuthCover
            title="Reset password"
            subtitle="Choose a new password for your account"
            illustration="/assets/images/auth/reset-password.svg"
            illustrationAlt=""
            footer={
                <Link href="/auth/login" className="uppercase text-primary underline transition hover:text-black dark:hover:text-white">
                    Back to sign in
                </Link>
            }
        >
            <ResetPasswordForm />
        </AuthCover>
    );
};

export default ResetPasswordPage;
