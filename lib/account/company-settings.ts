import type { AppRole } from '@/lib/auth/access';
import { formatProfilePhone } from '@/lib/account/settings';
import {
    validateCompanyStep,
    validateTruckStep,
    type TrailerMode,
} from '@/lib/onboarding/truck-share';

export const COMPANY_LOGO_BUCKET = 'company-logos';
export const COMPANY_LOGO_MAX_BYTES = 5 * 1024 * 1024;
export const COMPANY_LOGO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const SIGNED_COMPANY_LOGO_SECONDS = 600;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CompanyLogoMimeType = (typeof COMPANY_LOGO_MIME_TYPES)[number];

export function canSeeCompanySettings(role: AppRole): boolean {
    return role === 'tenant_owner' || role === 'platform_super_admin';
}

function isUuid(value: string): boolean {
    return UUID.test(value);
}

export function companyLogoExtension(contentType: string): 'jpg' | 'png' | 'webp' | null {
    if (contentType === 'image/jpeg') {
        return 'jpg';
    }
    if (contentType === 'image/png') {
        return 'png';
    }
    if (contentType === 'image/webp') {
        return 'webp';
    }
    return null;
}

export function companyLogoObjectPath(tenantId: string, contentType: string): string | null {
    if (!isUuid(tenantId)) {
        return null;
    }
    const ext = companyLogoExtension(contentType);
    if (!ext) {
        return null;
    }
    return `${tenantId}/logo.${ext}`;
}

export function isOwnCompanyLogoPath(tenantId: string, path: string | null | undefined): path is string {
    if (!path || !isUuid(tenantId)) {
        return false;
    }
    const normalized = path.replace(/^\/+/, '');
    if (normalized.includes('..')) {
        return false;
    }
    if (!normalized.startsWith(`${tenantId}/logo.`)) {
        return false;
    }
    const ext = normalized.slice(`${tenantId}/logo.`.length);
    return ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp';
}

type LogoUploadInput = { tenantId: string; contentType: string; size: number };

type Ok<T> = { ok: true; value: T };
type Err = { ok: false; error: string };

export function validateCompanyLogoUpload(input: LogoUploadInput): Ok<{ path: string; contentType: CompanyLogoMimeType }> | Err {
    const path = companyLogoObjectPath(input.tenantId, input.contentType);
    if (!path) {
        return { ok: false, error: 'Choose a JPEG, PNG, or WebP image.' };
    }
    if (input.size <= 0) {
        return { ok: false, error: 'Choose an image file.' };
    }
    if (input.size > COMPANY_LOGO_MAX_BYTES) {
        return { ok: false, error: 'Image is too large.' };
    }
    return { ok: true, value: { path, contentType: input.contentType as CompanyLogoMimeType } };
}

export function maskUsPhoneInput(value: string): string {
    const digits = value.replace(/\D/g, '').slice(0, 10);
    if (digits.length <= 3) {
        return digits.length ? `(${digits}` : '';
    }
    if (digits.length <= 6) {
        return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    }
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function validateCompanyPhone(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }
    const digits = trimmed.replace(/\D/g, '');
    const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
    if (national.length !== 10) {
        return 'Enter a valid 10-digit phone number.';
    }
    return null;
}

export function validateCompanyEmail(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }
    if (!EMAIL.test(trimmed)) {
        return 'Enter a valid email address.';
    }
    if (trimmed.length > 254) {
        return 'Email is too long.';
    }
    return null;
}

export function normalizeCompanyPhoneStorage(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }
    const error = validateCompanyPhone(trimmed);
    if (error) {
        return null;
    }
    return formatProfilePhone(trimmed);
}

export function validateCompanySettingsForm(input: {
    companyName: string;
    companyAddress: string;
    city: string;
    baseState: string;
    zipCode: string;
    companyPhone: string;
    companyEmail: string;
    truckUnitNumber: string;
    revenueSharePercent: string;
    equipmentChip: string;
    customEquipment: string;
    trailerMode: TrailerMode;
    trailerNumber: string;
}): Record<string, string> {
    const errors: Record<string, string> = { ...validateCompanyStep({ companyAddress: input.companyAddress, city: input.city, baseState: input.baseState, zipCode: input.zipCode }) };
    if (!input.companyName.trim()) {
        errors.companyName = 'Enter your company name.';
    } else if (input.companyName.trim().length > 160) {
        errors.companyName = 'Company name must be 160 characters or fewer.';
    }
    const phoneError = validateCompanyPhone(input.companyPhone);
    if (phoneError) {
        errors.companyPhone = phoneError;
    }
    const emailError = validateCompanyEmail(input.companyEmail);
    if (emailError) {
        errors.companyEmail = emailError;
    }
    const truckErrors = validateTruckStep({
        truckUnitNumber: input.truckUnitNumber,
        revenueSharePercent: input.revenueSharePercent,
        equipmentChip: input.equipmentChip,
        customEquipment: input.customEquipment,
        trailerMode: input.trailerMode,
        trailerNumber: input.trailerNumber,
    });
    return { ...errors, ...truckErrors };
}

export function companyInitials(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) {
        return '?';
    }
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
        return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
    }
    return trimmed.slice(0, 2).toUpperCase();
}