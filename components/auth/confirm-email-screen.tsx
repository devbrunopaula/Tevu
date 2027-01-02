'use client';

import { AuthSubmit } from '@/components/auth/auth-field';
import IconCircleCheck from '@/components/icon/icon-circle-check';
import IconMail from '@/components/icon/icon-mail';
import { useTranslation } from '@/components/i18n/use-translation';
import {
    CONFIRM_EMAIL_REDIRECT_DELAY_MS,
    CONFIRM_EMAIL_VERIFICATION_POLL_MS,
    emailConfirmationCallbackUrl,
} from '@/lib/auth/confirm-email-auto-redirect';
import { withEmailConfirmedQuery } from '@/lib/auth/onboarding-resume';
import { resolveClientSignInRedirect } from '@/lib/auth/signup-client-redirect';
import { isEmailVerified, SIGNUP_EMAIL_SESSION_KEY } from '@/lib/auth/verified-email';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

const RESEND_COOLDOWN_SECONDS = 45;

type ConfirmEmailScreenProps = {
    initialEmail: string;
    /** Set when landing from `/auth/callback` with `?confirmed=1`. */
    initialConfirmed?: boolean;
    /** Expired or invalid confirmation link. */
    initialExpiredLink?: boolean;
};

const ConfirmEmailScreen = ({ initialEmail, initialConfirmed = false, initialExpiredLink = false }: ConfirmEmailScreenProps) => {
    const { t } = useTranslation();
    const [email, setEmail] = useState(initialEmail);
    const [phase, setPhase] = useState<'waiting' | 'redirecting'>(initialConfirmed ? 'redirecting' : 'waiting');
    const [pending, setPending] = useState(false);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [cooldown, setCooldown] = useState(0);
    const redirectStarted = useRef(false);
    const supabase = createBrowserSupabaseClient();

    useEffect(() => {
        if (initialEmail) {
            return;
        }
        try {
            const stored = sessionStorage.getItem(SIGNUP_EMAIL_SESSION_KEY);
            if (stored) {
                setEmail(stored);
            }
        } catch {
            // ignore
        }
    }, [initialEmail]);

    useEffect(() => {
        if (cooldown <= 0) {
            return;
        }
        const timer = window.setInterval(() => {
            setCooldown((current) => (current > 0 ? current - 1 : 0));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [cooldown]);

    const beginRedirect = useCallback(() => {
        if (redirectStarted.current || !supabase) {
            return;
        }
        redirectStarted.current = true;
        setPhase('redirecting');
        window.setTimeout(() => {
            void (async () => {
                const { data } = await supabase.auth.getUser();
                const user = data.user;
                if (!user || !isEmailVerified(user)) {
                    return;
                }
                const { data: profile } = await supabase.from('user_profiles').select('is_platform_super_admin').eq('id', user.id).maybeSingle();
                const destination = await resolveClientSignInRedirect(supabase, user.id, {
                    isPlatformSuperAdmin: (profile as { is_platform_super_admin?: boolean } | null)?.is_platform_super_admin === true,
                    nextPath: null,
                    emailVerified: true,
                    userEmail: user.email,
                });
                window.location.assign(withEmailConfirmedQuery(destination));
            })();
        }, CONFIRM_EMAIL_REDIRECT_DELAY_MS);
    }, [supabase]);

    useEffect(() => {
        if (initialConfirmed) {
            beginRedirect();
        }
    }, [beginRedirect, initialConfirmed]);

    useEffect(() => {
        if (phase === 'redirecting' || !supabase) {
            return;
        }

        const checkVerified = async () => {
            const { data } = await supabase.auth.getUser();
            if (data.user && isEmailVerified(data.user)) {
                beginRedirect();
            }
        };

        void checkVerified();

        const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
            if (session?.user && isEmailVerified(session.user)) {
                beginRedirect();
            }
        });

        const recheckOnFocus = () => {
            if (document.visibilityState === 'visible') {
                void checkVerified();
            }
        };

        document.addEventListener('visibilitychange', recheckOnFocus);
        window.addEventListener('focus', recheckOnFocus);
        const interval = window.setInterval(() => {
            void checkVerified();
        }, CONFIRM_EMAIL_VERIFICATION_POLL_MS);

        return () => {
            authListener.subscription.unsubscribe();
            document.removeEventListener('visibilitychange', recheckOnFocus);
            window.removeEventListener('focus', recheckOnFocus);
            window.clearInterval(interval);
        };
    }, [beginRedirect, phase, supabase]);

    const resend = useCallback(async () => {
        if (!email.trim() || pending || cooldown > 0) {
            return;
        }
        if (!supabase) {
            setError(t('supabase_not_configured'));
            return;
        }
        setPending(true);
        setError(null);
        setFeedback(null);
        const { error: resendError } = await supabase.auth.resend({
            type: 'signup',
            email: email.trim(),
            options: {
                emailRedirectTo: emailConfirmationCallbackUrl(window.location.origin),
            },
        });
        setPending(false);
        if (resendError) {
            setError(resendError.message);
            return;
        }
        setFeedback(t('confirm_email_resent'));
        setCooldown(RESEND_COOLDOWN_SECONDS);
    }, [cooldown, email, pending, supabase, t]);

    const displayEmail = email.trim() || t('confirm_email_unknown');

    if (initialExpiredLink) {
        return (
            <div className="panel mx-auto w-full max-w-[540px] rounded-xl border border-[#e0e6ed] bg-white px-6 py-8 text-center shadow-[0_8px_40px_rgba(0,0,0,0.06)] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                <p className="mx-auto inline-block rounded-full bg-danger/10 px-4 py-1.5 text-sm font-semibold text-danger">{t('confirm_email_expired_badge')}</p>
                <h1 className="mt-4 text-2xl font-extrabold text-black dark:text-white-light">{t('confirm_email_expired_title')}</h1>
                <p className="mt-3 text-sm leading-relaxed text-white-dark">{t('confirm_email_expired_body')}</p>
                <div className="mt-6">
                    <AuthSubmit
                        label={cooldown > 0 ? t('confirm_email_resend_wait', { seconds: String(cooldown) }) : t('confirm_email_resend')}
                        pendingLabel={t('confirm_email_resending')}
                        pending={pending}
                        disabled={!email.trim() || cooldown > 0}
                        type="button"
                        className="!mt-0"
                        onClick={() => void resend()}
                    />
                </div>
            </div>
        );
    }

    if (phase === 'redirecting') {
        return (
            <div className="panel mx-auto w-full max-w-[540px] rounded-xl border border-[#e0e6ed] bg-white px-6 py-8 text-center shadow-[0_8px_40px_rgba(0,0,0,0.06)] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-success">
                    <IconCircleCheck className="h-7 w-7" />
                </div>
                <p className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full bg-success/10 px-4 py-1.5 text-sm font-semibold text-success">
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-success/30 border-t-success" aria-hidden />
                    {t('confirm_email_redirecting')}
                </p>
                <h1 className="mt-4 text-2xl font-extrabold text-black dark:text-white-light">{t('confirm_email_title')}</h1>
            </div>
        );
    }

    return (
        <div className="panel mx-auto w-full max-w-[540px] rounded-xl border border-[#e0e6ed] bg-white px-6 py-8 text-center shadow-[0_8px_40px_rgba(0,0,0,0.06)] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                <IconMail className="h-7 w-7" />
            </div>
            <p className="mx-auto mt-5 inline-block rounded-full bg-primary/10 px-4 py-1.5 text-sm font-semibold text-primary">{t('confirm_email_badge')}</p>
            <h1 className="mt-4 text-2xl font-extrabold text-black dark:text-white-light">{t('confirm_email_title')}</h1>
            <p className="mt-3 text-sm leading-relaxed text-white-dark">
                {t('confirm_email_body_prefix')}{' '}
                <span className="font-bold text-black dark:text-white-light">{displayEmail}</span>. {t('confirm_email_body_suffix')}
            </p>
            <p className="mt-4 rounded-md border border-[#e0e6ed] bg-[#f9fafb] px-3 py-2 text-sm font-semibold text-white-dark dark:border-[#1b2e4b] dark:bg-[#121c2c]">{t('confirm_email_expiry')}</p>
            {feedback ? (
                <p role="status" className="mt-4 text-sm font-semibold text-success">
                    {feedback}
                </p>
            ) : null}
            {error ? (
                <p role="alert" className="mt-4 text-sm font-semibold text-danger">
                    {error}
                </p>
            ) : null}
            <div className="mt-6">
                <AuthSubmit
                    label={cooldown > 0 ? t('confirm_email_resend_wait', { seconds: String(cooldown) }) : t('confirm_email_resend')}
                    pendingLabel={t('confirm_email_resending')}
                    pending={pending}
                    disabled={!email.trim() || cooldown > 0}
                    type="button"
                    className="!mt-0"
                    onClick={() => void resend()}
                />
            </div>
            <p className="mt-6 text-sm text-white-dark">
                <Link href="/auth/signup?fixEmail=1" className="font-semibold text-primary underline">
                    {t('confirm_email_wrong_email')}
                </Link>
            </p>
        </div>
    );
};

export default ConfirmEmailScreen;