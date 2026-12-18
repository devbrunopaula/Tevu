'use client';

import { AuthAlert, AuthField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import { useTranslation } from '@/components/i18n/use-translation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import Link from 'next/link';
import { FormEvent, useState } from 'react';

const networkMessage = formatAuthError('Failed to fetch');

const ResetPasswordForm = () => {
    const { t } = useTranslation();
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);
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
        if (password.length < 8) {
            setError(t('password_min_length'));
            return;
        }

        setPending(true);
        setError(null);
        const { data, error: userError } = await supabase.auth.getUser();
        if (userError || !data.user) {
            setPending(false);
            setError(t('open_reset_link'));
            return;
        }

        const { error: updateError } = await supabase.auth.updateUser({ password });
        setPending(false);
        if (updateError) {
            setError(localize(updateError.message));
            return;
        }

        setSuccess(true);
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate>
            {!supabase ? <AuthAlert tone="error">{t('supabase_env_missing')}</AuthAlert> : null}
            {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
            {success ? (
                <AuthAlert tone="success">
                    {t('password_updated')}{' '}
                    <Link href="/" className="underline">
                        {t('continue')}
                    </Link>
                </AuthAlert>
            ) : null}
            <AuthField
                id="password"
                label={t('new_password')}
                type="password"
                placeholder={t('enter_new_password')}
                autoComplete="new-password"
                icon="lock"
                value={password}
                onChange={setPassword}
                disabled={pending || success}
            />
            <AuthSubmit label={t('update_password')} pendingLabel={t('updating_password')} pending={pending || success} />
        </form>
    );
};

export default ResetPasswordForm;
