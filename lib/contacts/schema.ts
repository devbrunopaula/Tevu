export const CONTACT_TYPES = ['broker', 'shipper', 'receiver', 'vendor', 'other'] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];

export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
    broker: 'Broker',
    shipper: 'Shipper',
    receiver: 'Receiver',
    vendor: 'Vendor',
    other: 'Other',
};

export const CONTACT_CHANNELS = ['email', 'call', 'message'] as const;
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];

export const CONTACT_CHANNEL_LABELS: Record<ContactChannel, string> = {
    email: 'Email',
    call: 'Call',
    message: 'Message',
};

const ACTIVE_LOAD_STATUSES = new Set(['booked', 'picked_up', 'in_route']);

const LOAD_STATUS_LABELS: Record<string, string> = {
    booked: 'Booked',
    picked_up: 'Picked Up',
    in_route: 'In Route',
    delivered: 'Delivered',
    settled: 'Settled',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type ContactRecord = {
    id: string;
    fullName: string;
    company: string | null;
    role: string | null;
    contactType: ContactType | null;
    email: string | null;
    phone: string | null;
    streetAddress: string | null;
    location: string | null;
    customerSince: string | null;
    createdAt: string;
    updatedAt: string;
};

export type ContactNote = {
    id: string;
    body: string;
    createdAt: string;
    authorName: string;
    authorRole: string;
};

export type ContactConversation = {
    id: string;
    channel: ContactChannel;
    subject: string;
    summary: string | null;
    occurredAt: string;
    authorName: string;
};

export type LinkedLoad = {
    linkId: string;
    id: string;
    loadNumber: string | null;
    lane: string;
    date: string | null;
    revenueCents: number | null;
    status: string;
};

export type LinkableLoad = {
    id: string;
    loadNumber: string | null;
    lane: string;
    status: string;
};

export type LoadSummary = {
    total: number;
    active: number;
    revenueCents: number;
};

export type ContactBundle = {
    contact: ContactRecord;
    notes: ContactNote[];
    conversations: ContactConversation[];
    loads: {
        summary: LoadSummary;
        linked: LinkedLoad[];
        available: LinkableLoad[];
    };
};

export type ContactDraft = {
    fullName: string;
    company: string;
    role: string;
    contactType: '' | ContactType;
    email: string;
    phone: string;
    streetAddress: string;
    location: string;
    customerSince: string;
};

export type ContactWrite = {
    fullName: string;
    company: string | null;
    role: string | null;
    contactType: ContactType | null;
    email: string | null;
    phone: string | null;
    streetAddress: string | null;
    location: string | null;
    customerSince: string | null;
};

export type ContactField = keyof ContactDraft;
export type ContactFieldErrors = Partial<Record<ContactField, string>>;

export type NoteWrite = { body: string };
export type ConversationWrite = {
    channel: ContactChannel;
    subject: string;
    summary: string | null;
    occurredAt: string | null;
};

export const EMPTY_CONTACT_DRAFT: ContactDraft = {
    fullName: '',
    company: '',
    role: '',
    contactType: '',
    email: '',
    phone: '',
    streetAddress: '',
    location: '',
    customerSince: '',
};

export function isUuid(value: string): boolean {
    return UUID_RE.test(value);
}

export function isContactType(value: string): value is ContactType {
    return (CONTACT_TYPES as readonly string[]).includes(value);
}

export function isContactChannel(value: string): value is ContactChannel {
    return (CONTACT_CHANNELS as readonly string[]).includes(value);
}

/** User-facing role. Database role names never reach the screen. */
export function memberRoleLabel(role: string | null | undefined): string {
    switch (role) {
        case 'tenant_owner':
            return 'Owner';
        case 'dispatcher':
            return 'Office Staff';
        case 'driver':
            return 'Driver';
        case 'platform_super_admin':
            return 'Admin';
        default:
            return '';
    }
}

export function contactInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
        return '?';
    }
    if (parts.length === 1) {
        return parts[0].slice(0, 2).toUpperCase();
    }
    const first = parts[0]?.[0] ?? '';
    const last = parts[parts.length - 1]?.[0] ?? '';
    return `${first}${last}`.toUpperCase();
}

export function contactTypeLabel(value: ContactType | null): string {
    return value ? CONTACT_TYPE_LABELS[value] : '';
}

export function channelLabel(value: ContactChannel): string {
    return CONTACT_CHANNEL_LABELS[value];
}

export function loadStatusLabel(status: string): string {
    return LOAD_STATUS_LABELS[status] ?? 'Open';
}

export function companyRoleLine(company: string | null, role: string | null): string {
    return [company?.trim(), role?.trim()].filter(Boolean).join(' / ');
}

export function formatLane(originCity: string | null, originState: string | null, destinationCity: string | null, destinationState: string | null): string {
    const origin = [originCity, originState].filter(Boolean).join(', ');
    const destination = [destinationCity, destinationState].filter(Boolean).join(', ');
    if (origin && destination) {
        return `${origin} → ${destination}`;
    }
    return origin || destination || '—';
}

export function formatCustomerSince(value: string | null): string | null {
    const date = parseDate(value);
    if (!date) {
        return null;
    }
    const label = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
    return `Customer since ${label}`;
}

export function formatDay(value: string | null): string {
    const date = parseDate(value);
    if (!date) {
        return '—';
    }
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export function formatStamp(value: string | null): string {
    if (!value) {
        return '';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
    const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(date);
    return `${day} · ${time}`;
}

export function formatRevenue(cents: number): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function draftFromContact(contact: ContactRecord): ContactDraft {
    return {
        fullName: contact.fullName,
        company: contact.company ?? '',
        role: contact.role ?? '',
        contactType: contact.contactType ?? '',
        email: contact.email ?? '',
        phone: contact.phone ?? '',
        streetAddress: contact.streetAddress ?? '',
        location: contact.location ?? '',
        customerSince: contact.customerSince ?? '',
    };
}

export function filterContacts(contacts: readonly ContactRecord[], query: string): ContactRecord[] {
    const needle = query.trim().toLowerCase();
    if (!needle) {
        return [...contacts];
    }
    return contacts.filter((contact) => {
        const haystack = [contact.fullName, contact.company, contact.email, contact.phone, contact.location].filter(Boolean).join('\n').toLowerCase();
        return haystack.includes(needle);
    });
}

export function summarizeLinkedLoads(loads: readonly { status: string; revenueCents: number | null }[]): LoadSummary {
    let active = 0;
    let revenueCents = 0;
    for (const load of loads) {
        if (ACTIVE_LOAD_STATUSES.has(load.status)) {
            active += 1;
        }
        if (load.revenueCents != null && Number.isFinite(load.revenueCents)) {
            revenueCents += load.revenueCents;
        }
    }
    return { total: loads.length, active, revenueCents };
}

export function validateContactDraft(draft: ContactDraft): { ok: true; data: ContactWrite } | { ok: false; error: string; fields: ContactFieldErrors } {
    const fields: ContactFieldErrors = {};
    const fullName = draft.fullName.trim();
    if (!fullName) {
        fields.fullName = 'Name is required.';
    } else if (fullName.length > 160) {
        fields.fullName = 'Name must be 160 characters or fewer.';
    }

    const company = optionalText(draft.company, 160, 'Company must be 160 characters or fewer.');
    const role = optionalText(draft.role, 120, 'Role must be 120 characters or fewer.');
    const phone = optionalText(draft.phone, 40, 'Phone must be 40 characters or fewer.');
    const streetAddress = optionalText(draft.streetAddress, 400, 'Street address must be 400 characters or fewer.');
    const location = optionalText(draft.location, 160, 'Location must be 160 characters or fewer.');
    if (!company.ok) fields.company = company.error;
    if (!role.ok) fields.role = role.error;
    if (!phone.ok) fields.phone = phone.error;
    if (!streetAddress.ok) fields.streetAddress = streetAddress.error;
    if (!location.ok) fields.location = location.error;

    let contactType: ContactType | null = null;
    const typeValue = draft.contactType.trim();
    if (typeValue) {
        if (!isContactType(typeValue)) {
            fields.contactType = 'Choose a contact type.';
        } else {
            contactType = typeValue;
        }
    }

    let email: string | null = null;
    const emailValue = draft.email.trim();
    if (emailValue) {
        if (emailValue.length > 180 || !EMAIL_RE.test(emailValue)) {
            fields.email = 'Enter a valid email.';
        } else {
            email = emailValue;
        }
    }

    let customerSince: string | null = null;
    const sinceValue = draft.customerSince.trim();
    if (sinceValue) {
        if (!parseDate(sinceValue)) {
            fields.customerSince = 'Enter a valid date.';
        } else {
            customerSince = sinceValue.slice(0, 10);
        }
    }

    const error = Object.values(fields)[0];
    if (error) {
        return { ok: false, error, fields };
    }

    return {
        ok: true,
        data: {
            fullName,
            company: company.ok ? company.value : null,
            role: role.ok ? role.value : null,
            contactType,
            email,
            phone: phone.ok ? phone.value : null,
            streetAddress: streetAddress.ok ? streetAddress.value : null,
            location: location.ok ? location.value : null,
            customerSince,
        },
    };
}

export function parseContactBody(body: unknown): { ok: true; data: ContactWrite } | { ok: false; error: string; fields: ContactFieldErrors } {
    if (!isRecord(body)) {
        return { ok: false, error: 'Invalid request.', fields: {} };
    }
    return validateContactDraft({
        fullName: asText(body.fullName),
        company: asText(body.company),
        role: asText(body.role),
        contactType: asText(body.contactType) as ContactDraft['contactType'],
        email: asText(body.email),
        phone: asText(body.phone),
        streetAddress: asText(body.streetAddress),
        location: asText(body.location),
        customerSince: asText(body.customerSince),
    });
}

export function parseNoteBody(body: unknown): { ok: true; data: NoteWrite } | { ok: false; error: string } {
    if (!isRecord(body)) {
        return { ok: false, error: 'Invalid request.' };
    }
    const note = asText(body.body).trim();
    if (!note) {
        return { ok: false, error: 'Write a note before saving.' };
    }
    if (note.length > 4000) {
        return { ok: false, error: 'Notes must be 4000 characters or fewer.' };
    }
    return { ok: true, data: { body: note } };
}

export function parseConversationBody(body: unknown): { ok: true; data: ConversationWrite } | { ok: false; error: string } {
    if (!isRecord(body)) {
        return { ok: false, error: 'Invalid request.' };
    }
    const channel = asText(body.channel).trim();
    if (!isContactChannel(channel)) {
        return { ok: false, error: 'Choose Email, Call, or Message.' };
    }
    const subject = asText(body.subject).trim();
    if (!subject) {
        return { ok: false, error: 'Subject is required.' };
    }
    if (subject.length > 200) {
        return { ok: false, error: 'Subject must be 200 characters or fewer.' };
    }
    const summaryText = asText(body.summary).trim();
    if (summaryText.length > 2000) {
        return { ok: false, error: 'Summary must be 2000 characters or fewer.' };
    }
    const occurredRaw = asText(body.occurredAt).trim();
    let occurredAt: string | null = null;
    if (occurredRaw) {
        const parsed = new Date(occurredRaw);
        if (Number.isNaN(parsed.getTime())) {
            return { ok: false, error: 'Enter a valid date and time.' };
        }
        occurredAt = parsed.toISOString();
    }
    return {
        ok: true,
        data: {
            channel,
            subject,
            summary: summaryText || null,
            occurredAt,
        },
    };
}

export function parseLoadLinkBody(body: unknown): { ok: true; loadId: string } | { ok: false; error: string } {
    if (!isRecord(body)) {
        return { ok: false, error: 'Invalid request.' };
    }
    const loadId = asText(body.loadId).trim();
    if (!isUuid(loadId)) {
        return { ok: false, error: 'Choose a load.' };
    }
    return { ok: true, loadId };
}

export function responseHasInternalTerms(value: unknown): boolean {
    return /\b(tenant_id|multi-tenant|row-level security|\brls\b|postgres|landstar)\b/i.test(JSON.stringify(value));
}

function optionalText(value: string, max: number, message: string): { ok: true; value: string | null } | { ok: false; error: string } {
    const trimmed = value.trim();
    if (!trimmed) {
        return { ok: true, value: null };
    }
    if (trimmed.length > max) {
        return { ok: false, error: message };
    }
    return { ok: true, value: trimmed };
}

function parseDate(value: string | null | undefined): Date | null {
    if (!value) {
        return null;
    }
    const match = DATE_RE.exec(value.trim());
    if (!match) {
        return null;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return null;
    }
    return date;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asText(value: unknown): string {
    return typeof value === 'string' ? value : '';
}
