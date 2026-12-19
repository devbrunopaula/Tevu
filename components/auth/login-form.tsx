'use client';

import { AuthAlert, AuthField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import { useTranslation } from '@/components/i18n/use-translation';
import { signInDestination } from '@/lib/auth/access';
import { devSignInAliasesEnabled, resolveDevSignInEmail, type DevSignInContext } from '@/lib/auth/dev-sign-in';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { loadSignInProfile, stageSignedInShell } from '@/lib/theme/profile-theme';

type LoginFormProps = {
    nextPath: string | null;
    callbackError: string | null;
    signInContext?: DevSignInContext;
};

const networkMessage = formatAuthError('Failed to fetch');

const LoginForm = ({ nextPath, callbackError, signInContext = {} }: LoginFormProps) => {
    const router = useRouter();
    const { t } = useTranslation();
    const aliasesEnabled = devSignInAliasesEnabled(signInContext);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [dismissedCallback, setDismissedCallback] = useState(false);
    const [accepted, setAccepted] = useState(false);
    const submitting = useRef(false);
    const supabase = createBrowserSupabaseClient();
    const callbackMessage = !dismissedCallback && callbackError === 'auth_callback' ? t('invalid_sign_in_link') : null;
    const visibleError = error ?? callbackMessage;

    const localize = (message: string) => {
        const formatted = formatAuthError(message);
        return formatted === networkMessage ? t('network_error') : formatted;
    };

    const submitForm = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (submitting.current || accepted) {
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

        submitting.current = true;
        setError(null);
        const signInEmail = resolveDevSignInEmail(email, signInContext);
        let signInError: { message: string } | null = null;
        let signedInUserId: string | null = null;
        try {
            const result = await supabase.auth.signInWithPassword({
                email: signInEmail,
                password,
            });
            signInError = result.error;
            signedInUserId = result.data.user?.id ?? null;
        } catch (caught) {
            submitting.current = false;
            setError(localize(caught instanceof Error ? caught.message : 'Failed to fetch'));
            return;
        }

        if (signInError) {
            submitting.current = false;
            setError(localize(signInError.message));
            return;
        }

        // The spinner stays off until the credentials are accepted, so a rejected
        // attempt never flashes it. Paint it before the signed-in page replaces this one.
        flushSync(() => {
            setAccepted(true);
        });
        let shell: { theme: 'light' | 'dark' | 'system'; hideLeftNav: boolean; language: 'en' | 'pt' | 'es' } = { theme: 'light', hideLeftNav: false, language: 'en' };
        let isPlatformSuperAdmin = false;
        if (signedInUserId) {
            try {
                const profile = await loadSignInProfile(signedInUserId);
                shell = profile.shell;
                isPlatformSuperAdmin = profile.isPlatformSuperAdmin;
            } catch {
                shell = { theme: 'light', hideLeftNav: false, language: 'en' };
                isPlatformSuperAdmin = false;
            }
        }
        stageSignedInShell(shell);
        // One navigation. Refreshing the login URL lets the middleware redirect paint
        // the destination without changing the address, and fetches the home page twice.
        router.replace(signInDestination(nextPath, isPlatformSuperAdmin ? 'platform_super_admin' : 'tenant_owner'));
    };

    return (
        <form className="space-y-5 dark:text-white" onSubmit={submitForm} noValidate>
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
                type={aliasesEnabled ? 'text' : 'email'}
                placeholder={t('enter_email')}
                autoComplete="email"
                icon="mail"
                value={email}
                onChange={(value) => {
                    setEmail(value);
                    setError(null);
                }}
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
            />
            <AuthSubmit label={t('sign_in')} pendingLabel={t('sign_in')} pending={accepted} />
            <div className="text-center">
                <Link href="/auth/forgot-password" className="text-sm font-semibold text-primary underline">
                    {t('forgot_password')}
                </Link>
            </div>
        </form>
    );
};

export default LoginForm;
