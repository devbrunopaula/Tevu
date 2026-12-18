'use client';

import { AuthAlert, AuthField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import { useTranslation } from '@/components/i18n/use-translation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';

const networkMessage = formatAuthError('Failed to fetch');

const SignupForm = () => {
    const router = useRouter();
    const { t } = useTranslation();
    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [pending, setPending] = useState(false);
    const supabase = createBrowserSupabaseClient();

    const localize = (message: string) => {
        const formatted = formatAuthError(message);
        return formatted === networkMessage ? t('network_error') : formatted;
    };

    const submitForm = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!supabase) {
            setError(t('supabase_not_configured'));
            return;
        }
        if (!fullName.trim() || !email.trim() || !password) {
            setError(t('enter_name_email_password'));
            return;
        }
        if (password.length < 8) {
            setError(t('password_min_length'));
            return;
        }

        setPending(true);
        setError(null);
        setSuccess(null);
        const origin = window.location.origin;
        const { data, error: signUpError } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
                data: { full_name: fullName.trim() },
                emailRedirectTo: `${origin}/auth/callback?next=/`,
            },
        });
        setPending(false);

        if (signUpError) {
            setError(localize(signUpError.message));
            return;
        }

        if (data.session) {
            router.push('/');
            router.refresh();
            return;
        }

        setSuccess(t('confirm_email'));
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate>
            {!supabase ? <AuthAlert tone="error">{t('supabase_env_missing')}</AuthAlert> : null}
            {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
            {success ? <AuthAlert tone="success">{success}</AuthAlert> : null}
            <AuthField
                id="name"
                label={t('name')}
                type="text"
                placeholder={t('enter_name')}
                autoComplete="name"
                icon="user"
                value={fullName}
                onChange={setFullName}
                disabled={pending || Boolean(success)}
            />
            <AuthField
                id="email"
                label={t('email')}
                type="email"
                placeholder={t('enter_email')}
                autoComplete="email"
                icon="mail"
                value={email}
                onChange={setEmail}
                disabled={pending || Boolean(success)}
            />
            <AuthField
                id="password"
                label={t('password')}
                type="password"
                placeholder={t('enter_password')}
                autoComplete="new-password"
                icon="lock"
                value={password}
                onChange={setPassword}
                disabled={pending || Boolean(success)}
            />
            <AuthSubmit label={t('sign_up')} pendingLabel={t('creating_account')} pending={pending} disabled={Boolean(success)} />
        </form>
    );
};

export default SignupForm;
