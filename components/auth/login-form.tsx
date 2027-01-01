'use client';

import { AuthAlert, AuthField, AuthPasswordField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import IconFaceId from '@/components/icon/icon-face-id';
import { useTranslation } from '@/components/i18n/use-translation';
import { resolveClientSignInRedirect } from '@/lib/auth/signup-client-redirect';
import { confirmEmailRedirect, isEmailVerified } from '@/lib/auth/verified-email';
import { devSignInAliasesEnabled, resolveDevSignInEmail, type DevSignInContext } from '@/lib/auth/dev-sign-in';
import { authenticateWithPasskey, passkeyClientMessage, passkeysSupported } from '@/lib/auth/passkey-client';
import { PASSKEY_BUTTON_CLASS } from '@/lib/auth/passkey-styles';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import Link from 'next/link';
import { FormEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { loadSignInProfile, stageSignedInShell } from '@/lib/theme/profile-theme';
import { defaultAccountShell, type AccountShell } from '@/lib/theme/shell';

type LoginFormProps = {
    nextPath: string | null;
    callbackError: string | null;
    emailConfirmed?: boolean;
    signedOutElsewhere?: boolean;
    signInContext?: DevSignInContext;
};

const networkMessage = formatAuthError('Failed to fetch');

function passkeyEmailHint(email: string, signInContext: DevSignInContext): string | null {
    const typed = email.trim();
    if (!typed) {
        return null;
    }
    const resolved = resolveDevSignInEmail(typed, signInContext);
    if (!resolved.includes('@') || /\s/.test(resolved)) {
        return null;
    }
    return resolved;
}

function navigateAfterSignIn(destination: string) {
    window.location.replace(destination);
}

const LoginForm = ({ nextPath, callbackError, emailConfirmed = false, signedOutElsewhere = false, signInContext = {} }: LoginFormProps) => {
    const { t } = useTranslation();
    const aliasesEnabled = devSignInAliasesEnabled(signInContext);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [dismissedCallback, setDismissedCallback] = useState(false);
    const [accepted, setAccepted] = useState(false);
    const [passkeyPending, setPasskeyPending] = useState(false);
    const [passkeyError, setPasskeyError] = useState<string | null>(null);
    const [dismissedNotice, setDismissedNotice] = useState(false);
    const [dismissedEmailConfirmed, setDismissedEmailConfirmed] = useState(false);
    const submitting = useRef(false);
    const supabase = createBrowserSupabaseClient();
    const callbackMessage = !dismissedCallback && callbackError === 'auth_callback' && !emailConfirmed ? t('invalid_sign_in_link') : null;
    const visibleError = error ?? callbackMessage;

    const localize = (message: string) => {
        const formatted = formatAuthError(message);
        return formatted === networkMessage ? t('network_error') : formatted;
    };

    const submitForm = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (submitting.current || accepted || passkeyPending) {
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
        let signedInUser: { id: string; email?: string; email_confirmed_at?: string | null } | null = null;
        try {
            const result = await supabase.auth.signInWithPassword({
                email: signInEmail,
                password,
            });
            signInError = result.error;
            signedInUser = result.data.user;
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

        if (signedInUser && !isEmailVerified(signedInUser)) {
            submitting.current = false;
            navigateAfterSignIn(confirmEmailRedirect(signedInUser.email));
            return;
        }

        let stamped = false;
        try {
            const response = await fetch('/api/auth/session', { method: 'POST', cache: 'no-store' });
            stamped = response.ok;
        } catch {
            stamped = false;
        }
        if (!stamped) {
            submitting.current = false;
            try {
                await supabase.auth.signOut({ scope: 'local' });
            } catch {
                // The new Supabase session could not be stamped. Clearing this browser is best-effort.
            }
            setError(t('session_start_failed'));
            return;
        }

        // The spinner stays off until the credentials are accepted, so a rejected
        // attempt never flashes it. Paint it before the signed-in page replaces this one.
        flushSync(() => {
            setAccepted(true);
        });
        let shell: AccountShell = defaultAccountShell();
        let isPlatformSuperAdmin = false;
        if (signedInUserId) {
            try {
                const profile = await loadSignInProfile(signedInUserId);
                shell = profile.shell;
                isPlatformSuperAdmin = profile.isPlatformSuperAdmin;
            } catch {
                shell = defaultAccountShell();
                isPlatformSuperAdmin = false;
            }
        }
        stageSignedInShell(shell);
        // Full-page navigation avoids the client router cache that records "/" → /auth/login
        // while signed out (common for Home Screen PWAs opened at /).
        if (signedInUserId) {
            const destination = await resolveClientSignInRedirect(supabase, signedInUserId, {
                isPlatformSuperAdmin,
                nextPath,
                emailVerified: true,
                userEmail: signedInUser?.email,
            });
            navigateAfterSignIn(destination);
        } else {
            navigateAfterSignIn('/');
        }
    };

    const signInWithPasskey = async () => {
        if (submitting.current || accepted || passkeyPending) {
            return;
        }
        setPasskeyError(null);
        if (!passkeysSupported()) {
            setPasskeyError(t('passkey_unsupported'));
            return;
        }
        setPasskeyPending(true);
        try {
            const redirectTo = await authenticateWithPasskey({
                email: passkeyEmailHint(email, signInContext),
                nextPath,
            });
            let userId: string | null = null;
            if (supabase) {
                const { data } = await supabase.auth.getUser();
                userId = data.user?.id ?? null;
            }
            let shell: AccountShell = defaultAccountShell();
            if (userId) {
                try {
                    const profile = await loadSignInProfile(userId);
                    shell = profile.shell;
                } catch {
                    shell = defaultAccountShell();
                }
            }
            stageSignedInShell(shell);
            navigateAfterSignIn(redirectTo);
        } catch (caught) {
            setPasskeyPending(false);
            setPasskeyError(t(passkeyClientMessage(caught)));
        }
    };

    return (
        <form className="space-y-3.5 dark:text-white md:space-y-4" onSubmit={submitForm} noValidate>
            {!supabase ? <AuthAlert tone="error">{t('supabase_env_missing')}</AuthAlert> : null}
            {emailConfirmed && !dismissedEmailConfirmed ? (
                <AuthAlert tone="info" onDismiss={() => setDismissedEmailConfirmed(true)}>
                    {t('sign_in_email_confirmed_info')}
                </AuthAlert>
            ) : null}
            {signedOutElsewhere && !dismissedNotice ? (
                <AuthAlert tone="info" onDismiss={() => setDismissedNotice(true)}>
                    {t('signed_out_other_device')}
                </AuthAlert>
            ) : null}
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
                    setDismissedNotice(true);
                }}
            />
            <AuthPasswordField
                id="password"
                label={t('password')}
                placeholder={t('enter_password')}
                autoComplete="current-password"
                value={password}
                onChange={(value) => {
                    setPassword(value);
                    setError(null);
                    setDismissedNotice(true);
                }}
            />
            <AuthSubmit label={t('sign_in')} pendingLabel={t('sign_in')} pending={accepted} disabled={passkeyPending} />
            <div className="text-center">
                <Link href="/auth/forgot-password" className="text-sm font-semibold text-primary underline">
                    {t('forgot_password')}
                </Link>
            </div>
            <div className="flex items-center gap-3" aria-hidden="true">
                <span className="h-px flex-1 bg-[#e0e6ed] dark:bg-white/20" />
                <span className="text-xs font-bold uppercase tracking-[0.18em] text-white-dark">{t('or_divider')}</span>
                <span className="h-px flex-1 bg-[#e0e6ed] dark:bg-white/20" />
            </div>
            <div>
                <button
                    type="button"
                    className={`${PASSKEY_BUTTON_CLASS} flex w-full items-center justify-center gap-2 px-4 text-sm font-bold uppercase text-primary disabled:cursor-not-allowed disabled:opacity-80`}
                    onClick={() => void signInWithPasskey()}
                    disabled={passkeyPending || accepted}
                    aria-busy={passkeyPending}
                >
                    {passkeyPending ? (
                        <>
                            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" aria-hidden />
                            <span>{t('passkey_working')}</span>
                        </>
                    ) : (
                        <>
                            <IconFaceId className="h-5 w-5 shrink-0 text-primary" />
                            <span>{t('sign_in_with_passkey')}</span>
                        </>
                    )}
                </button>
                {passkeyError ? (
                    <p role="alert" className="mt-2 text-center text-sm font-semibold text-danger">
                        {passkeyError}
                    </p>
                ) : null}
            </div>
        </form>
    );
};

export default LoginForm;
