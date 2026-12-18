'use client';

import { AuthAlert, AuthField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';

const SignupForm = () => {
    const router = useRouter();
    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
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
        if (!fullName.trim() || !email.trim() || !password) {
            setError('Enter your name, email, and password.');
            return;
        }
        if (password.length < 8) {
            setError('Use at least 8 characters for your password.');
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
            setError(formatAuthError(signUpError.message));
            return;
        }

        if (data.session) {
            router.push('/');
            router.refresh();
            return;
        }

        setSuccess('Check your email to confirm your account. After you confirm, sign in.');
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate>
            {!supabase ? <AuthAlert tone="error">Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.</AuthAlert> : null}
            {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
            {success ? <AuthAlert tone="success">{success}</AuthAlert> : null}
            <AuthField id="name" label="Name" type="text" placeholder="Enter Name" autoComplete="name" icon="user" value={fullName} onChange={setFullName} disabled={pending || Boolean(success)} />
            <AuthField id="email" label="Email" type="email" placeholder="Enter Email" autoComplete="email" icon="mail" value={email} onChange={setEmail} disabled={pending || Boolean(success)} />
            <AuthField
                id="password"
                label="Password"
                type="password"
                placeholder="Enter Password"
                autoComplete="new-password"
                icon="lock"
                value={password}
                onChange={setPassword}
                disabled={pending || Boolean(success)}
            />
            <AuthSubmit label="Sign up" pendingLabel="Creating account..." pending={pending || Boolean(success)} />
        </form>
    );
};

export default SignupForm;
