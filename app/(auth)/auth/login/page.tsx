import AuthCover, { AuthFooterLink } from '@/components/auth/auth-cover';
import LoginForm from '@/components/auth/login-form';
import { getTranslation } from '@/i18n';
import type { DevSignInContext } from '@/lib/auth/dev-sign-in';
import { Metadata } from 'next';
import { headers } from 'next/headers';
import React from 'react';

export function generateMetadata(): Metadata {
    const { t } = getTranslation();
    return { title: t('sign_in') };
}

function singleParam(value: string | string[] | undefined) {
    return typeof value === 'string' ? value : null;
}

function signInContext(): DevSignInContext {
    const incoming = headers();
    return {
        host: incoming.get('host'),
        forwardedHost: incoming.get('x-forwarded-host'),
        vercelEnv: process.env.VERCEL_ENV ?? null,
    };
}

const LoginPage = ({
    searchParams,
}: {
    searchParams: { next?: string | string[]; error?: string | string[]; reason?: string | string[]; confirmed?: string | string[] };
}) => {
    return (
        <AuthCover
            titleKey="sign_in"
            subtitleKey="sign_in_subtitle"
            illustration="/assets/images/auth/login.svg"
            illustrationAlt=""
            watermark="panel"
            variant="sign-in"
            footer={<AuthFooterLink prefixKey="no_account" linkKey="sign_up" href="/auth/signup" />}
        >
            <LoginForm
                nextPath={singleParam(searchParams.next)}
                callbackError={singleParam(searchParams.error)}
                emailConfirmed={singleParam(searchParams.confirmed) === '1'}
                signedOutElsewhere={singleParam(searchParams.reason) === 'signed_out_other_device'}
                signInContext={signInContext()}
            />
        </AuthCover>
    );
};

export default LoginPage;
