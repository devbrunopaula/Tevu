'use client';

import { AuthAlert, AuthField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import { useTranslation } from '@/components/i18n/use-translation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { FormEvent, useState } from 'react';

const networkMessage = formatAuthError('Failed to fetch');

const ForgotPasswordForm = () => {
    const { t } = useTranslation();
    const [email, setEmail] = useState('');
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
        if (!email.trim()) {
            setError(t('enter_your_email'));
            return;
        }

        setPending(true);
        setError(null);
        setSuccess(null);
        const origin = window.location.origin;
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: `${origin}/auth/callback?next=/auth/reset-password`,
        });
        setPending(false);

        if (resetError) {
            setError(localize(resetError.message));
            return;
        }

        setSuccess(t('reset_email_sent'));
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate>
            {!supabase ? <AuthAlert tone="error">{t('supabase_env_missing')}</AuthAlert> : null}
            {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
            {success ? <AuthAlert tone="success">{success}</AuthAlert> : null}
            <AuthField id="email" label={t('email')} type="email" placeholder={t('enter_email')} autoComplete="email" icon="mail" value={email} onChange={setEmail} disabled={pending} />
            <AuthSubmit label={t('recover')} pendingLabel={t('sending_reset_link')} pending={pending || Boolean(success)} />
        </form>
    );
};

export default ForgotPasswordForm;
