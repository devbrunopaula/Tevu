'use client';

import { AuthAlert, AuthField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import SigningInOverlay from '@/components/auth/signing-in-overlay';
import { safeNextPath } from '@/lib/auth/access';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';

type LoginFormProps = {
    nextPath: string | null;
    callbackError: string | null;
};

const LoginForm = ({ nextPath, callbackError }: LoginFormProps) => {
    const router = useRouter();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(callbackError === 'auth_callback' ? 'That sign-in link is invalid or expired. Request a new one.' : null);
    const [pending, setPending] = useState(false);
    const supabase = createBrowserSupabaseClient();

    const submitForm = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (pending) {
            return;
        }
        if (!supabase) {
            setError('Supabase is not configured. Add the public URL and anon key, then try again.');
            return;
        }
        if (!email.trim() || !password) {
            setError('Enter your email and password.');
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
            setError(formatAuthError(signInError.message));
            return;
        }

        router.push(safeNextPath(nextPath));
        router.refresh();
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate aria-busy={pending}>
            {pending ? <SigningInOverlay /> : null}
            {!supabase ? <AuthAlert tone="error">Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.</AuthAlert> : null}
            {error ? (
                <AuthAlert tone="error" onDismiss={() => setError(null)}>
                    {error}
                </AuthAlert>
            ) : null}
            <AuthField
                id="email"
                label="Email"
                type="email"
                placeholder="Enter Email"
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
                label="Password"
                type="password"
                placeholder="Enter Password"
                autoComplete="current-password"
                icon="lock"
                value={password}
                onChange={(value) => {
                    setPassword(value);
                    setError(null);
                }}
                disabled={pending}
            />
            <AuthSubmit label="Sign in" pendingLabel="Signing in..." pending={pending} />
            <div className="text-center">
                <Link href="/auth/forgot-password" className="text-sm font-semibold text-primary underline">
                    Forgot password?
                </Link>
            </div>
        </form>
    );
};

export default LoginForm;
