export const PASSWORD_RULE_IDS = ['minLength', 'caseAndNumber', 'special'] as const;

export type PasswordRuleId = (typeof PASSWORD_RULE_IDS)[number];

export type PasswordRuleState = Record<PasswordRuleId, boolean>;

export function passwordRuleState(password: string): PasswordRuleState {
    return {
        minLength: password.length >= 8,
        caseAndNumber: /[A-Z]/.test(password) && /[a-z]/.test(password) && /\d/.test(password),
        special: /[^A-Za-z0-9]/.test(password),
    };
}

export function passwordMeetsRules(password: string): boolean {
    const rules = passwordRuleState(password);
    return rules.minLength && rules.caseAndNumber && rules.special;
}