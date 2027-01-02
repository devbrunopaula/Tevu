/**
 * Non-sensitive signup fields persisted in sessionStorage across steps (not passwords).
 */

export const SIGNUP_DRAFT_SESSION_KEY = 'tevu-signup-draft';

export type SignupDraftFields = {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    termsAccepted: boolean;
};

export type SignupDraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

export function readSignupDraft(storage: SignupDraftStorage | null | undefined): SignupDraftFields | null {
    if (!storage) {
        return null;
    }
    try {
        const raw = storage.getItem(SIGNUP_DRAFT_SESSION_KEY);
        if (!raw) {
            return null;
        }
        const parsed: unknown = JSON.parse(raw);
        if (!isRecord(parsed)) {
            return null;
        }
        return {
            firstName: typeof parsed.firstName === 'string' ? parsed.firstName : '',
            lastName: typeof parsed.lastName === 'string' ? parsed.lastName : '',
            email: typeof parsed.email === 'string' ? parsed.email : '',
            phone: typeof parsed.phone === 'string' ? parsed.phone : '',
            termsAccepted: parsed.termsAccepted === true,
        };
    } catch {
        return null;
    }
}

export function writeSignupDraft(storage: SignupDraftStorage | null | undefined, draft: SignupDraftFields): void {
    if (!storage) {
        return;
    }
    try {
        storage.setItem(SIGNUP_DRAFT_SESSION_KEY, JSON.stringify(draft));
    } catch {
        // sessionStorage may be full or blocked.
    }
}

export function clearSignupDraft(storage: SignupDraftStorage | null | undefined): void {
    if (!storage) {
        return;
    }
    try {
        storage.removeItem(SIGNUP_DRAFT_SESSION_KEY);
    } catch {
        // ignore
    }
}

export function isEmailRelatedSignUpMessage(message: string): boolean {
    const normalized = message.toLowerCase();
    return (
        normalized.includes('email') ||
        normalized.includes('already registered') ||
        normalized.includes('already exists') ||
        normalized.includes('user already')
    );
}

/** Scroll signup email into view, focus, and select existing text. */
export function focusSignupEmailInput(documentLike: Document, inputId = 'email'): boolean {
    const el = documentLike.getElementById(inputId);
    if (!el || !(el instanceof HTMLInputElement)) {
        return false;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus();
    el.select();
    return documentLike.activeElement === el;
}