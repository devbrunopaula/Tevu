import AuthCover from '@/components/auth/auth-cover';
import AuthPlaceholderForm from '@/components/auth/auth-placeholder-form';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Sign in',
};

const notice = 'Auth is not wired yet. Submitting this form does not sign you in. Supabase Auth will replace this placeholder in a later change.';

const LoginPage = () => {
    return (
        <AuthCover
            title="Sign in"
            subtitle="Enter your email and password to continue"
            illustration="/assets/images/auth/login.svg"
            illustrationAlt=""
            footer={
                <>
                    Don&apos;t have an account?&nbsp;
                    <Link href="/auth/signup" className="uppercase text-primary underline transition hover:text-black dark:hover:text-white">
                        Sign up
                    </Link>
                </>
            }
        >
            <AuthPlaceholderForm
                notice={notice}
                submitLabel="Sign in"
                fields={[
                    { id: 'email', label: 'Email', type: 'email', placeholder: 'Enter Email', autoComplete: 'email', icon: 'mail' },
                    { id: 'password', label: 'Password', type: 'password', placeholder: 'Enter Password', autoComplete: 'current-password', icon: 'lock' },
                ]}
            />
            <div className="mt-4 text-center">
                <Link href="/auth/forgot-password" className="text-sm font-semibold text-primary underline">
                    Forgot password?
                </Link>
            </div>
        </AuthCover>
    );
};

export default LoginPage;
