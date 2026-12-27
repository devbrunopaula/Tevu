import { UNIT_TYPE_LABELS, type UnitType } from '@/lib/equipment/types';
import type { ProfitMapContact, ProfitMapLoad } from '@/lib/profit-map/types';

export type ProfitMapAgentIdentity = {
    key: string;
    label: string;
    shortLabel: string;
};

const EQUIPMENT_ALIASES: Record<string, string> = {
    dry_van: 'Dry Van',
    dryvan: 'Dry Van',
    'dry van': 'Dry Van',
    reefer: 'Reefer',
    flatbed: 'Flatbed',
    step_deck: 'Step Deck',
    'step deck': 'Step Deck',
    rgn: 'RGN',
};

export function normalizeEquipmentLabel(value: string | null | undefined): string | null {
    const trimmed = value?.trim();
    if (!trimmed) return null;
    const alias = EQUIPMENT_ALIASES[trimmed.toLowerCase().replace(/[_-]+/g, ' ')] ?? EQUIPMENT_ALIASES[trimmed.toLowerCase()];
    if (alias) return alias;
    if ((UNIT_TYPE_LABELS as Record<string, string>)[trimmed]) {
        const label = UNIT_TYPE_LABELS[trimmed as UnitType];
        return label === 'Tractor' || label === 'Other' ? null : label;
    }
    return trimmed;
}

export function equipmentFromProfiles(truckType: string | null | undefined, unitTypes: readonly string[] = []): string[] {
    const set = new Set<string>();
    const truck = normalizeEquipmentLabel(truckType);
    if (truck) set.add(truck);
    for (const unitType of unitTypes) {
        const label = normalizeEquipmentLabel(unitType);
        if (label) set.add(label);
    }
    return Array.from(set).sort((left, right) => left.localeCompare(right));
}

export function shortPersonName(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '';
    if (parts.length === 1) return parts[0]!;
    const first = parts[0]!;
    const last = parts[parts.length - 1]!;
    if (/^[A-Za-z]\.?$/.test(first)) {
        return `${first.replace('.', '')}. ${last}`;
    }
    return `${first[0]!.toUpperCase()}. ${last}`;
}

export function parseBrokerAgent(raw: string | null | undefined): { company: string | null; person: string | null } {
    const value = raw?.trim() ?? '';
    if (!value) return { company: null, person: null };
    const paren = /^(.*?)\s*\((.+)\)\s*$/.exec(value);
    if (paren?.[1] && paren[2]) {
        return { company: paren[1].trim(), person: paren[2].trim() };
    }
    const split = value.split(/\s+[—–-]\s+/);
    if (split.length >= 2) {
        return { company: split[0]!.trim(), person: split.slice(1).join(' — ').trim() };
    }
    return { company: value, person: null };
}

function slugKey(value: string): string {
    return value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
}

function matchContact(company: string | null, person: string | null, contacts: readonly ProfitMapContact[]): ProfitMapContact | null {
    const companyNeedle = company?.trim().toLowerCase() ?? '';
    const personNeedle = person?.trim().toLowerCase() ?? '';
    if (!companyNeedle && !personNeedle) return null;
    return (
        contacts.find((contact) => {
            const contactCompany = contact.company?.trim().toLowerCase() ?? '';
            const contactName = contact.fullName.trim().toLowerCase();
            if (companyNeedle && contactCompany && contactCompany === companyNeedle) return true;
            if (personNeedle && contactName === personNeedle) return true;
            if (companyNeedle && contactName === companyNeedle) return true;
            return false;
        }) ?? null
    );
}

export function resolveAgentIdentity(load: Pick<ProfitMapLoad, 'brokerOrAgent' | 'agentCode'>, contacts: readonly ProfitMapContact[] = []): ProfitMapAgentIdentity {
    const parsed = parseBrokerAgent(load.brokerOrAgent);
    const matched = matchContact(parsed.company, parsed.person, contacts);
    const company = parsed.company || matched?.company?.trim() || null;
    const person = parsed.person || matched?.fullName.trim() || null;
    const code = load.agentCode?.trim() || null;
    const label = company && person ? `${company} (${shortPersonName(person)})` : company || person || code || 'Unassigned';
    const shortLabel = company || person || code || 'Unassigned';
    const key = slugKey(code && !company && !person ? code : label) || 'unassigned';
    return { key, label, shortLabel };
}

export function matchesAgent(load: Pick<ProfitMapLoad, 'brokerOrAgent' | 'agentCode'>, agentKey: string | null, contacts: readonly ProfitMapContact[] = []): boolean {
    if (!agentKey) return true;
    return resolveAgentIdentity(load, contacts).key === agentKey;
}

export function collectAgents(
    loads: readonly ProfitMapLoad[],
    contacts: readonly ProfitMapContact[] = [],
): ProfitMapAgentIdentity[] {
    const map = new Map<string, ProfitMapAgentIdentity>();
    for (const load of loads) {
        const identity = resolveAgentIdentity(load, contacts);
        if (!map.has(identity.key)) {
            map.set(identity.key, identity);
        }
    }
    return Array.from(map.values()).sort((left, right) => left.label.localeCompare(right.label));
}

export function parseProfitMapAgent(value: string | null | undefined): string | null {
    const trimmed = (value ?? '').trim().toLowerCase();
    if (!trimmed || trimmed === 'all' || /^all agents/.test(trimmed)) {
        return null;
    }
    return slugKey(trimmed) || null;
}

export function parseProfitMapView(value: string | null | undefined): 'loads' | 'agents' {
    return (value ?? '').trim().toLowerCase() === 'agents' ? 'agents' : 'loads';
}
