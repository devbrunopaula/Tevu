import type { SettlementStatus } from '@/lib/settlements/types';

export type SettlementAction = 'save_draft' | 'approve' | 'mark_paid';

export function canTransition(from: SettlementStatus, action: SettlementAction): boolean {
    if (action === 'save_draft') {
        return from === 'draft';
    }
    if (action === 'approve') {
        return from === 'draft';
    }
    if (action === 'mark_paid') {
        return from === 'approved';
    }
    return false;
}

export function nextStatus(from: SettlementStatus, action: SettlementAction): SettlementStatus | null {
    if (!canTransition(from, action)) {
        return null;
    }
    if (action === 'save_draft') {
        return 'draft';
    }
    if (action === 'approve') {
        return 'approved';
    }
    return 'paid';
}

export function assertPaymentDetails(method: string | null | undefined, reference: string | null | undefined): string | null {
    const payMethod = (method ?? '').trim();
    const payReference = (reference ?? '').trim();
    if (!payMethod) {
        return 'Enter a payment method.';
    }
    if (!payReference) {
        return 'Enter a payment reference.';
    }
    if (payMethod.length > 40) {
        return 'Payment method is too long.';
    }
    if (payReference.length > 80) {
        return 'Payment reference is too long.';
    }
    return null;
}
