'use client';

import { AuthAlert, AuthField, AuthPasswordField, AuthSubmit, formatAuthError } from '@/components/auth/auth-field';
import LegalDocumentModal, { type LegalDocument } from '@/components/auth/legal-document-modal';
import { SignupProgressOverlay } from '@/components/auth/signup-progress-overlay';
import { useTranslation } from '@/components/i18n/use-translation';
import {
    clearSignupDraft,
    focusSignupEmailInput,
    isEmailRelatedSignUpMessage,
    readSignupDraft,
    writeSignupDraft,
    type SignupDraftFields,
} from '@/lib/auth/signup-draft';
import {
    SIGNUP_COMPLETE_REDIRECT_DELAY_MS,
    SIGNUP_PROGRESS_TOAST_ID,
    signupNeedsWorkspaceStage,
    signupStageMessageKey,
    type SignupProgressStage,
} from '@/lib/auth/signup-progress';
import { isValidEmailFormat } from '@/lib/auth/email-format';
import { emailConfirmationCallbackUrl } from '@/lib/auth/confirm-email-auto-redirect';
import { registerActiveSessionFromBrowser } from '@/lib/auth/register-active-session-client';
import { SIGNUP_EMAIL_SESSION_KEY } from '@/lib/auth/verified-email';
import { formatUsPhoneInput, isCompleteUsPhone, usPhoneDigitsForStorage } from '@/lib/auth/us-phone';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { TOAST_DEFAULT_DURATION_MS, toast } from '@/lib/ui/toast';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState } from 'react';

const networkMessage = formatAuthError('Failed to fetch');

type SignupFormProps = {
    /** User returned from confirm-email to fix a typo. */
    initialFixEmail?: boolean;
};

const SignupForm = ({ initialFixEmail = false }: SignupFormProps) => {
    const router = useRouter();
    const { t } = useTranslation();
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [phone, setPhone] = useState('');
    const [termsAccepted, setTermsAccepted] = useState(false);
    const [legalDocument, setLegalDocument] = useState<LegalDocument | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [emailError, setEmailError] = useState<string | null>(null);
    const [phoneError, setPhoneError] = useState<string | null>(null);
    const [termsError, setTermsError] = useState<string | null>(null);
    const [pending, setPending] = useState(false);
    const [progressStage, setProgressStage] = useState<SignupProgressStage | null>(null);
    const [hydrated, setHydrated] = useState(false);
    const emailInputRef = useRef<HTMLInputElement>(null);
    const pendingEmailFocus = useRef(false);
    const supabase = createBrowserSupabaseClient();

    const localize = (message: string) => {
        const formatted = formatAuthError(message);
        return formatted === networkMessage ? t('network_error') : formatted;
    };

    const validateEmail = (value: string) => {
        if (!value.trim()) {
            return t('enter_your_email');
        }
        if (!isValidEmailFormat(value)) {
            return t('signup_email_invalid');
        }
        return null;
    };

    const validatePhone = (value: string) => {
        if (!value.trim()) {
            return t('signup_phone_required');
        }
        if (!isCompleteUsPhone(value)) {
            return t('signup_phone_invalid');
        }
        return null;
    };

    const draftSnapshot = (): SignupDraftFields => ({
        firstName,
        lastName,
        email,
        phone,
        termsAccepted,
    });

    const applyEmailFieldError = (message: string) => {
        setEmailError(message);
        pendingEmailFocus.current = true;
        setError(null);
    };

    const syncProgressToast = (stage: SignupProgressStage) => {
        const message = t(signupStageMessageKey(stage));
        if (stage === 'complete') {
            toast.update(SIGNUP_PROGRESS_TOAST_ID, {
                variant: 'success',
                message: t('signup_success_welcome'),
                durationMs: TOAST_DEFAULT_DURATION_MS,
            });
            return;
        }
        toast.loading(message, { id: SIGNUP_PROGRESS_TOAST_ID });
    };

    const clearSubmitProgress = () => {
        setProgressStage(null);
        toast.dismiss(SIGNUP_PROGRESS_TOAST_ID);
    };

    const finishSubmitFailure = (message: string, options?: { emailField?: boolean }) => {
        clearSubmitProgress();
        setPending(false);
        if (options?.emailField) {
            applyEmailFieldError(message);
        } else {
            setError(message);
        }
        toast.error(message);
    };

    useEffect(() => {
        const draft = readSignupDraft(typeof window !== 'undefined' ? sessionStorage : null);
        if (draft) {
            setFirstName(draft.firstName);
            setLastName(draft.lastName);
            setEmail(draft.email);
            setPhone(draft.phone);
            setTermsAccepted(draft.termsAccepted);
        }
        if (initialFixEmail) {
            setEmailError(t('signup_email_correct_prompt'));
            pendingEmailFocus.current = true;
        }
        setHydrated(true);
    }, [initialFixEmail]);

    useEffect(() => {
        if (!hydrated) {
            return;
        }
        writeSignupDraft(typeof window !== 'undefined' ? sessionStorage : null, draftSnapshot());
    }, [hydrated, firstName, lastName, email, phone, termsAccepted]);

    useEffect(() => {
        if (!pendingEmailFocus.current) {
            return;
        }
        pendingEmailFocus.current = false;
        const frame = window.requestAnimationFrame(() => {
            focusSignupEmailInput(document, 'email');
        });
        return () => window.cancelAnimationFrame(frame);
    }, [emailError, hydrated]);

    const submitForm = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!supabase) {
            const message = t('supabase_not_configured');
            setError(message);
            toast.error(message);
            return;
        }

        const trimmedFirst = firstName.trim();
        const trimmedLast = lastName.trim();
        const trimmedEmail = email.trim();
        const nextEmailError = validateEmail(trimmedEmail);
        const nextPhoneError = validatePhone(phone);

        setEmailError(nextEmailError);
        setPhoneError(nextPhoneError);
        setTermsError(termsAccepted ? null : t('signup_terms_required'));

        if (!trimmedFirst || !trimmedLast) {
            const message = t('signup_name_required');
            setError(message);
            toast.error(message);
            return;
        }
        if (nextEmailError) {
            applyEmailFieldError(nextEmailError);
            toast.error(nextEmailError);
            return;
        }
        if (nextPhoneError) {
            setError(null);
            toast.error(nextPhoneError);
            return;
        }
        if (!password) {
            const message = t('enter_email_and_password');
            setError(message);
            toast.error(message);
            return;
        }
        if (password.length < 8) {
            const message = t('password_min_length');
            setError(message);
            toast.error(message);
            return;
        }
        if (!termsAccepted) {
            setError(null);
            toast.error(t('signup_terms_required'));
            return;
        }

        setPending(true);
        setError(null);
        setProgressStage('creating');
        syncProgressToast('creating');

        const origin = window.location.origin;
        const fullName = `${trimmedFirst} ${trimmedLast}`.trim();
        const phoneDigits = usPhoneDigitsForStorage(phone);
        const { data, error: signUpError } = await supabase.auth.signUp({
            email: trimmedEmail,
            password,
            options: {
                data: {
                    first_name: trimmedFirst,
                    last_name: trimmedLast,
                    full_name: fullName,
                    phone: phoneDigits,
                },
                emailRedirectTo: emailConfirmationCallbackUrl(origin),
            },
        });

        if (signUpError) {
            const message = localize(signUpError.message);
            finishSubmitFailure(message, { emailField: isEmailRelatedSignUpMessage(signUpError.message) });
            return;
        }

        if (data.user?.identities?.length === 0) {
            const message = 'An account with this email already exists. Please sign in.';
            finishSubmitFailure(message, { emailField: true });
            return;
        }

        writeSignupDraft(sessionStorage, draftSnapshot());

        const immediateSession = Boolean(data.session && data.user?.email_confirmed_at);
        if (signupNeedsWorkspaceStage(immediateSession, Boolean(data.user?.email_confirmed_at))) {
            setProgressStage('workspace');
            syncProgressToast('workspace');
            await supabase.auth.getSession();
        }

        setProgressStage('complete');
        syncProgressToast('complete');

        await new Promise((resolve) => window.setTimeout(resolve, SIGNUP_COMPLETE_REDIRECT_DELAY_MS));

        if (immediateSession) {
            const stamped = await registerActiveSessionFromBrowser();
            if (!stamped) {
                finishSubmitFailure(t('session_start_failed'));
                try {
                    await supabase.auth.signOut({ scope: 'local' });
                } catch {
                    // best-effort
                }
                return;
            }
            clearSignupDraft(sessionStorage);
            clearSubmitProgress();
            setPending(false);
            window.location.replace('/onboarding');
            return;
        }

        try {
            sessionStorage.setItem(SIGNUP_EMAIL_SESSION_KEY, trimmedEmail);
        } catch {
            // sessionStorage may be unavailable; query param still carries email.
        }
        clearSubmitProgress();
        setPending(false);
        router.push(`/auth/signup/confirm-email?email=${encodeURIComponent(trimmedEmail)}`);
    };

    const overlayMessage = progressStage ? t(signupStageMessageKey(progressStage)) : '';

    return (
        <>
            {progressStage ? <SignupProgressOverlay stage={progressStage} statusMessage={overlayMessage} /> : null}
            <form className="space-y-3 dark:text-white md:space-y-3.5" onSubmit={submitForm} noValidate>
                {!supabase ? <AuthAlert tone="error">{t('supabase_env_missing')}</AuthAlert> : null}
                {error ? <AuthAlert tone="error">{error}</AuthAlert> : null}
                <div className="grid grid-cols-2 gap-3">
                    <AuthField
                        id="first-name"
                        label={t('first_name')}
                        type="text"
                        placeholder={t('enter_first_name')}
                        autoComplete="given-name"
                        icon="user"
                        value={firstName}
                        onChange={setFirstName}
                        disabled={pending}
                    />
                    <AuthField
                        id="last-name"
                        label={t('last_name')}
                        type="text"
                        placeholder={t('enter_last_name')}
                        autoComplete="family-name"
                        icon="user"
                        value={lastName}
                        onChange={setLastName}
                        disabled={pending}
                    />
                </div>
                <AuthField
                    inputRef={emailInputRef}
                    id="email"
                    label={t('email')}
                    type="email"
                    placeholder={t('enter_email')}
                    autoComplete="email"
                    icon="mail"
                    value={email}
                    error={emailError}
                    onBlur={() => setEmailError(email.trim() ? validateEmail(email) : null)}
                    onChange={(value) => {
                        setEmail(value);
                        if (emailError) {
                            setEmailError(null);
                        }
                    }}
                    disabled={pending}
                />
                <AuthPasswordField
                    id="password"
                    label={t('create_password')}
                    placeholder={t('enter_password')}
                    autoComplete="new-password"
                    value={password}
                    onChange={setPassword}
                    disabled={pending}
                />
                <AuthField
                    id="phone"
                    label={t('phone_number')}
                    type="tel"
                    placeholder={t('signup_phone_placeholder')}
                    autoComplete="tel"
                    icon="phone"
                    value={phone}
                    error={phoneError}
                    onBlur={() => setPhoneError(phone.trim() ? validatePhone(phone) : null)}
                    onChange={(value) => {
                        setPhone(formatUsPhoneInput(value));
                        if (phoneError) {
                            setPhoneError(null);
                        }
                    }}
                    disabled={pending}
                />
                <TermsCheckbox
                    accepted={termsAccepted}
                    termsError={termsError}
                    onAcceptedChange={(value) => {
                        setTermsAccepted(value);
                        if (value) {
                            setTermsError(null);
                        }
                    }}
                    onOpenLegal={setLegalDocument}
                    t={t}
                />
                <AuthSubmit label={t('create_account')} pendingLabel={t('creating_account')} pending={pending} />
            </form>
            <LegalDocumentModal document={legalDocument} onClose={() => setLegalDocument(null)} />
        </>
    );
};

function TermsCheckbox({
    accepted,
    termsError,
    onAcceptedChange,
    onOpenLegal,
    t,
}: {
    accepted: boolean;
    termsError: string | null;
    onAcceptedChange: (value: boolean) => void;
    onOpenLegal: (doc: LegalDocument) => void;
    t: (key: string) => string;
}) {
    return (
        <div>
            <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" className="form-checkbox mt-0.5" checked={accepted} onChange={(event) => onAcceptedChange(event.target.checked)} />
                <span className="text-sm text-white-dark">
                    {t('signup_terms_prefix')}{' '}
                    <button type="button" className="font-semibold text-primary underline" onClick={() => onOpenLegal('terms')}>
                        {t('terms_of_service')}
                    </button>{' '}
                    {t('signup_terms_and')}{' '}
                    <button type="button" className="font-semibold text-primary underline" onClick={() => onOpenLegal('privacy')}>
                        {t('privacy_policy')}
                    </button>
                </span>
            </label>
            {termsError ? (
                <p role="alert" className="mt-1 text-sm font-semibold text-danger">
                    {termsError}
                </p>
            ) : null}
        </div>
    );
}

export default SignupForm;