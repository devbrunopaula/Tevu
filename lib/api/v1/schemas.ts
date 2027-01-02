import { z } from 'zod';
import { API_SCOPES, DOC_TYPES, LOAD_STATUSES, PLAN_TIERS } from '@/lib/api/v1/types';

const stateCode = z
    .string()
    .trim()
    .regex(/^[A-Z]{2}$/);

const day = z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/);

const money = z.number().int().nonnegative();

const optionalText = (max: number) => z.string().trim().min(1).max(max);

export const createLoadSchema = z
    .object({
        load_number: optionalText(64).nullable().optional(),
        status: z.enum(LOAD_STATUSES).optional(),
        origin_city: optionalText(80).nullable().optional(),
        origin_state: stateCode.nullable().optional(),
        destination_city: optionalText(80).nullable().optional(),
        destination_state: stateCode.nullable().optional(),
        pickup_date: day.nullable().optional(),
        delivery_date: day.nullable().optional(),
        broker_or_agent: optionalText(120).nullable().optional(),
        loaded_miles: z.number().nonnegative().nullable().optional(),
        linehaul_cents: money.nullable().optional(),
        fsc_cents: money.nullable().optional(),
        accessorials_cents: money.nullable().optional(),
        bco_share_percent: z.number().min(0).max(100).nullable().optional(),
    })
    .strict();

export const patchLoadSchema = createLoadSchema.refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update.',
});

export const profitMapQuerySchema = z.object({
    mode: z.enum(['pickup', 'delivery']).optional(),
    metric: z.enum(['rpm', 'net_profit', 'load_count']).optional(),
    equipment: z.string().trim().min(1).max(80).optional(),
    range: z.enum(['6m', '3m', '12m', 'ytd', 'all', 'last_6_months', 'last_3_months', 'last_12_months', 'all_time']).optional(),
    state: z
        .string()
        .trim()
        .regex(/^[A-Za-z]{2}$/)
        .optional(),
    agent: z.string().trim().min(1).max(80).optional(),
    view: z.enum(['loads', 'agents']).optional(),
});

export const listLoadsQuerySchema = z.object({
    status: z.enum(LOAD_STATUSES).optional(),
    pickup_from: day.optional(),
    pickup_to: day.optional(),
    delivery_from: day.optional(),
    delivery_to: day.optional(),
    load_number: z.string().trim().min(1).max(64).optional(),
    page: z.coerce.number().int().min(1).default(1),
    per_page: z.coerce.number().int().min(1).max(100).default(25),
});

export const createDocumentSchema = z
    .object({
        file_name: z.string().trim().min(1).max(180),
        mime_type: z.string().trim().min(1).max(120),
        doc_type: z.enum(DOC_TYPES).default('other'),
        content_base64: z.string().min(1).max(14_000_000),
    })
    .strict();

export const createApiKeySchema = z
    .object({
        name: z.string().trim().min(1).max(80),
        scopes: z.array(z.enum(API_SCOPES)).min(1).max(API_SCOPES.length),
        expires_in: z.enum(['never', '90d', '1y']).default('never'),
    })
    .strict();

export const planSettingSchema = z.object({
    plan_tier: z.enum(PLAN_TIERS),
    api_enabled: z.boolean(),
    rate_limit_per_minute: z.number().int().min(1).max(10000).nullable(),
    max_keys: z.number().int().min(0).max(1000).nullable(),
});

export const adminActionSchema = z.discriminatedUnion('action', [
    z.object({ action: z.literal('set_traffic_paused'), traffic_paused: z.boolean() }).strict(),
    z.object({ action: z.literal('save_plans'), plans: z.array(planSettingSchema).length(3) }).strict(),
    z.object({ action: z.literal('set_company_paused'), company_id: z.string().uuid(), paused: z.boolean() }).strict(),
    z.object({ action: z.literal('revoke_company_keys'), company_id: z.string().uuid() }).strict(),
]);

export type CreateLoadInput = z.infer<typeof createLoadSchema>;
export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;
export type AdminAction = z.infer<typeof adminActionSchema>;
