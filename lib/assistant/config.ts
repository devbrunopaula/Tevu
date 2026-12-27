import type { PlanTier } from '@/lib/api/v1/types';
import { BRUNO_ADMIN_CHIPS, BRUNO_ADMIN_GREETING, BRUNO_ADMIN_PERSONALITY } from '@/lib/assistant/copy';

export const BRUNO_ARTICLE_CATEGORIES = ['Loads', 'Billing', 'Loads & Billing', 'Fuel', 'Settings', 'Dashboard', 'Settlements', 'Maintenance'] as const;

export type BrunoArticleCategory = (typeof BRUNO_ARTICLE_CATEGORIES)[number];

export type BrunoPlanLimits = {
    dailyQuestionsPerUser: number;
    solo: { enabled: boolean };
    fleet: { enabled: boolean };
    enterprise: { enabled: boolean };
};

export const DEFAULT_BRUNO_PLAN_LIMITS: BrunoPlanLimits = {
    dailyQuestionsPerUser: 50,
    solo: { enabled: false },
    fleet: { enabled: true },
    enterprise: { enabled: true },
};

export const BRUNO_PLAN_GATES: ReadonlyArray<{ planTier: PlanTier; label: string }> = [
    { planTier: 'solo', label: 'Starter Plan' },
    { planTier: 'fleet', label: 'Pro Plan' },
    { planTier: 'enterprise', label: 'Fleet Plan' },
];

export const BRUNO_INPUT_USD_PER_MILLION = 0.2;
export const BRUNO_OUTPUT_USD_PER_MILLION = 0.5;

export function estimateBrunoCostUsd(inputTokens: number, outputTokens: number): number {
    const cost = (Math.max(0, inputTokens) * BRUNO_INPUT_USD_PER_MILLION + Math.max(0, outputTokens) * BRUNO_OUTPUT_USD_PER_MILLION) / 1_000_000;
    return Number(cost.toFixed(8));
}

export function normalizeBrunoQuestion(question: string): string {
    return question.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 1000);
}

export function parsePlanLimits(value: unknown): BrunoPlanLimits {
    const record = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    const daily = Number(record.dailyQuestionsPerUser);
    return {
        dailyQuestionsPerUser: Number.isFinite(daily) ? Math.min(1000, Math.max(1, Math.round(daily))) : DEFAULT_BRUNO_PLAN_LIMITS.dailyQuestionsPerUser,
        solo: { enabled: planEnabled(record.solo, DEFAULT_BRUNO_PLAN_LIMITS.solo.enabled) },
        fleet: { enabled: planEnabled(record.fleet, DEFAULT_BRUNO_PLAN_LIMITS.fleet.enabled) },
        enterprise: { enabled: planEnabled(record.enterprise, DEFAULT_BRUNO_PLAN_LIMITS.enterprise.enabled) },
    };
}

function planEnabled(value: unknown, fallback: boolean): boolean {
    if (value && typeof value === 'object' && !Array.isArray(value) && 'enabled' in value) {
        return (value as { enabled?: unknown }).enabled === true;
    }
    return fallback;
}

export function parseStarterChips(value: unknown, fallback: readonly string[] = BRUNO_ADMIN_CHIPS): string[] {
    if (!Array.isArray(value)) {
        return [...fallback];
    }
    const chips = value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter((item) => item.length > 0 && item.length <= 80);
    return chips.slice(0, 8);
}

export function defaultBrunoSettings(): {
    enabled: boolean;
    greeting: string;
    personalityPrompt: string;
    monthlySpendCapUsd: number;
    planLimits: BrunoPlanLimits;
    starterChips: string[];
} {
    return {
        enabled: true,
        greeting: BRUNO_ADMIN_GREETING,
        personalityPrompt: BRUNO_ADMIN_PERSONALITY,
        monthlySpendCapUsd: 50,
        planLimits: { ...DEFAULT_BRUNO_PLAN_LIMITS },
        starterChips: [...BRUNO_ADMIN_CHIPS],
    };
}

export function planAllowsBruno(planTier: PlanTier | null, limits: BrunoPlanLimits, isPlatformAdmin: boolean): boolean {
    if (isPlatformAdmin) {
        return true;
    }
    if (!planTier) {
        return limits.solo.enabled;
    }
    return limits[planTier].enabled;
}

const LOW_CONFIDENCE =
    /\b(i (do not|don't) (know|have)|i'm not sure|i am not sure|not sure|can't help|cannot help|coming soon|nothing is listed yet|placeholder|do not invent|i don't have that)\b/i;

export function answerNeedsFollowUp(answer: string): boolean {
    const text = answer.trim();
    if (text.length < 24) {
        return true;
    }
    return LOW_CONFIDENCE.test(text);
}

export function formatUsd(amount: number, digits = 2): string {
    return `$${amount.toFixed(digits)}`;
}

export function formatCount(value: number): string {
    return new Intl.NumberFormat('en-US').format(value);
}

export function formatPercent(value: number): string {
    return `${Math.round(value)}%`;
}

export function formatArticleDate(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
