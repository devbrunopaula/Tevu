import AuthCover from '@/components/auth/auth-cover';
import AuthPlaceholderForm from '@/components/auth/auth-placeholder-form';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Forgot password',
};

const notice = 'Auth is not wired yet. Submitting this form does not send a reset email. Supabase Auth will replace this placeholder in a later change.';

const ForgotPasswordPage = () => {
    return (
        <AuthCover
            title="Forgot password"
            subtitle="Enter your email and we will send reset instructions once auth is connected"
            illustration="/assets/images/auth/reset-password.svg"
            illustrationAlt=""
            footer={
                <Link href="/auth/login" className="uppercase text-primary underline transition hover:text-black dark:hover:text-white">
                    Back to sign in
                </Link>
            }
        >
            <AuthPlaceholderForm
                notice={notice}
                submitLabel="Recover"
                fields={[{ id: 'email', label: 'Email', type: 'email', placeholder: 'Enter Email', autoComplete: 'email', icon: 'mail' }]}
            />
        </AuthCover>
    );
};

export default ForgotPasswordPage;
