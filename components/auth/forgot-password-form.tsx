'use client';

import { AuthAlert, AuthField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { FormEvent, useState } from 'react';

const ForgotPasswordForm = () => {
    const [email, setEmail] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [pending, setPending] = useState(false);
    const supabase = createBrowserSupabaseClient();

    const submitForm = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!supabase) {
            setError('Supabase is not configured. Add the public URL and anon key, then try again.');
            return;
        }
        if (!email.trim()) {
            setError('Enter your email.');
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
            setError(formatAuthError(resetError.message));
            return;
        }

        setSuccess('Check your email for a password reset link.');
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate>
            {!supabase ? <AuthAlert tone="error">Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.</AuthAlert> : null}
            {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
            {success ? <AuthAlert tone="success">{success}</AuthAlert> : null}
            <AuthField id="email" label="Email" type="email" placeholder="Enter Email" autoComplete="email" icon="mail" value={email} onChange={setEmail} disabled={pending} />
            <AuthSubmit label="Recover" pendingLabel="Sending reset link..." pending={pending || Boolean(success)} />
        </form>
    );
};

export default ForgotPasswordForm;
