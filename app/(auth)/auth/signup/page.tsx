import AuthCover from '@/components/auth/auth-cover';
import SignupForm from '@/components/auth/signup-form';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Sign up',
};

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
            <SignupForm />
        </AuthCover>
    );
};

export default SignupPage;
