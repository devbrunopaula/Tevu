'use client';

import { AuthAlert, AuthField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import Link from 'next/link';
import { FormEvent, useState } from 'react';

const ResetPasswordForm = () => {
    const [password, setPassword] = useState('');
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
        if (password.length < 8) {
            setError('Use at least 8 characters for your password.');
            return;
        }

        setPending(true);
        setError(null);
        const { data, error: userError } = await supabase.auth.getUser();
        if (userError || !data.user) {
            setPending(false);
            setError('Open the reset link from your email, then choose a new password.');
            return;
        }

        const { error: updateError } = await supabase.auth.updateUser({ password });
        setPending(false);
        if (updateError) {
            setError(formatAuthError(updateError.message));
            return;
        }

        setSuccess('Password updated. You can continue into Dashve.');
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate>
            {!supabase ? <AuthAlert tone="error">Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.</AuthAlert> : null}
            {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
            {success ? (
                <AuthAlert tone="success">
                    {success}{' '}
                    <Link href="/" className="underline">
                        Continue
                    </Link>
                </AuthAlert>
            ) : null}
            <AuthField
                id="password"
                label="New password"
                type="password"
                placeholder="Enter a new password"
                autoComplete="new-password"
                icon="lock"
                value={password}
                onChange={setPassword}
                disabled={pending || Boolean(success)}
            />
            <AuthSubmit label="Update password" pendingLabel="Updating password..." pending={pending || Boolean(success)} />
        </form>
    );
};

export default ResetPasswordForm;
