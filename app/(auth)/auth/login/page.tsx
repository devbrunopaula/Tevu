import AuthCover from '@/components/auth/auth-cover';
import LoginForm from '@/components/auth/login-form';
import { Metadata } from 'next';
import Link from 'next/link';
import React from 'react';

export const metadata: Metadata = {
    title: 'Sign in',
};

function singleParam(value: string | string[] | undefined) {
    return typeof value === 'string' ? value : null;
}

const LoginPage = ({ searchParams }: { searchParams: { next?: string | string[]; error?: string | string[] } }) => {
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
            <LoginForm nextPath={singleParam(searchParams.next)} callbackError={singleParam(searchParams.error)} />
        </AuthCover>
    );
};

export default LoginPage;
