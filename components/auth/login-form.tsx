'use client';

import { AuthAlert, AuthField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import SigningInOverlay from '@/components/auth/signing-in-overlay';
import { useTranslation } from '@/components/i18n/use-translation';
import { safeNextPath } from '@/lib/auth/access';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';

type LoginFormProps = {
    nextPath: string | null;
    callbackError: string | null;
};

const networkMessage = formatAuthError('Failed to fetch');

const LoginForm = ({ nextPath, callbackError }: LoginFormProps) => {
    const router = useRouter();
    const { t } = useTranslation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [dismissedCallback, setDismissedCallback] = useState(false);
    const [pending, setPending] = useState(false);
    const supabase = createBrowserSupabaseClient();
    const callbackMessage = !dismissedCallback && callbackError === 'auth_callback' ? t('invalid_sign_in_link') : null;
    const visibleError = error ?? callbackMessage;

    const localize = (message: string) => {
        const formatted = formatAuthError(message);
        return formatted === networkMessage ? t('network_error') : formatted;
    };

    const submitForm = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (pending) {
            return;
        }
        if (!supabase) {
            setError(t('supabase_not_configured'));
            return;
        }
        if (!email.trim() || !password) {
            setError(t('enter_email_and_password'));
            return;
        }

        setPending(true);
        setError(null);
        const { error: signInError } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
        });

        if (signInError) {
            setPending(false);
            setError(localize(signInError.message));
            return;
        }

        router.push(safeNextPath(nextPath));
        router.refresh();
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate aria-busy={pending}>
            {pending ? <SigningInOverlay /> : null}
            {!supabase ? <AuthAlert tone="error">{t('supabase_env_missing')}</AuthAlert> : null}
            {visibleError ? (
                <AuthAlert
                    tone="error"
                    onDismiss={() => {
                        if (error) {
                            setError(null);
                        } else {
                            setDismissedCallback(true);
                        }
                    }}
                >
                    {visibleError}
                </AuthAlert>
            ) : null}
            <AuthField
                id="email"
                label={t('email')}
                type="email"
                placeholder={t('enter_email')}
                autoComplete="email"
                icon="mail"
                value={email}
                onChange={(value) => {
                    setEmail(value);
                    setError(null);
                }}
                disabled={pending}
            />
            <AuthField
                id="password"
                label={t('password')}
                type="password"
                placeholder={t('enter_password')}
                autoComplete="current-password"
                icon="lock"
                value={password}
                onChange={(value) => {
                    setPassword(value);
                    setError(null);
                }}
                disabled={pending}
            />
            <AuthSubmit label={t('sign_in')} pendingLabel={t('signing_in')} pending={pending} />
            <div className="text-center">
                <Link href="/auth/forgot-password" className="text-sm font-semibold text-primary underline">
                    {t('forgot_password')}
                </Link>
            </div>
        </form>
    );
};

export default LoginForm;
