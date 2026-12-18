import AuthCover from '@/components/auth/auth-cover';
import AuthPlaceholderForm from '@/components/auth/auth-placeholder-form';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Sign up',
};

const notice = 'Auth is not wired yet. Submitting this form does not create an account. Supabase Auth will replace this placeholder in a later change.';

const SignupPage = () => {
    return (
        <AuthCover
            title="Sign up"
            subtitle="Create an account for your workspace"
            illustration="/assets/images/auth/register.svg"
            illustrationAlt=""
            footer={
                <>
                    Already have an account?&nbsp;
                    <Link href="/auth/login" className="uppercase text-primary underline transition hover:text-black dark:hover:text-white">
                        Sign in
                    </Link>
                </>
            }
        >
            <AuthPlaceholderForm
                notice={notice}
                submitLabel="Sign up"
                fields={[
                    { id: 'name', label: 'Name', type: 'text', placeholder: 'Enter Name', autoComplete: 'name', icon: 'user' },
                    { id: 'email', label: 'Email', type: 'email', placeholder: 'Enter Email', autoComplete: 'email', icon: 'mail' },
                    { id: 'password', label: 'Password', type: 'password', placeholder: 'Enter Password', autoComplete: 'new-password', icon: 'lock' },
                ]}
            />
        </AuthCover>
    );
};

export default SignupPage;
