import AuthCover from '@/components/auth/auth-cover';
import ForgotPasswordForm from '@/components/auth/forgot-password-form';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Forgot password',
};

const ForgotPasswordPage = () => {
    return (
        <AuthCover
            title="Forgot password"
            subtitle="Enter your email and we will send a reset link"
            illustration="/assets/images/auth/reset-password.svg"
            illustrationAlt=""
            footer={
                <Link href="/auth/login" className="uppercase text-primary underline transition hover:text-black dark:hover:text-white">
                    Back to sign in
                </Link>
            }
        >
            <ForgotPasswordForm />
        </AuthCover>
    );
};

export default ForgotPasswordPage;
