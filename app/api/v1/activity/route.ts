import { staffShortName } from '@/lib/activity/format';
import { guardApiRequest, completeGuarded } from '@/lib/api/v1-guard';
import { apiError } from '@/lib/api/v1/errors';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(async () => {
        const store = serviceApiStore();
        const auth = await guardApiRequest(request, store, 'audit:read', new Date());
        if (!auth.ok) {
            return auth.response;
        }
        const url = new URL(request.url);
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50));
        const offset = Math.max(0, Number(url.searchParams.get('offset') ?? 0) || 0);
        const client = createServiceRoleClient();
        let query = client
            .from('activity_log')
            .select('id, created_at, actor_user_id, actor_type, actor_role, actor_name, actor_email, area, action, summary, target, before, after, reason, ip_address, user_agent, device, request_id', { count: 'exact' })
            .eq('tenant_id', auth.tenantId)
            .eq('visibility', 'tenant')
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1);
        const area = url.searchParams.get('area');
        const action = url.searchParams.get('action');
        if (area) {
            query = query.eq('area', area);
        }
        if (action) {
            query = query.eq('action', action);
        }
        const { data, error, count } = await query;
        if (error) {
            return apiError(500, 'internal_error', 'Could not read the audit log.');
        }
        const response = Response.json({
            data: (data ?? []).map((row) => ({
                id: row.id,
                created_at: row.created_at,
                actor_id: row.actor_type === 'user' ? row.actor_user_id : null,
                actor_type: row.actor_type,
                actor_role: row.actor_type === 'staff' ? 'Platform support' : row.actor_role,
                actor_name: row.actor_type === 'staff' ? `Tevu Support · ${staffShortName(String(row.actor_name ?? ''))}` : row.actor_name,
                actor_email: row.actor_type === 'user' ? row.actor_email : null,
                ip_address: row.ip_address,
                device: row.device ?? row.user_agent,
                request_id: row.request_id,
                area: row.area,
                action: row.action,
                summary: row.summary,
                target: row.actor_type === 'api_key' ? row.target : null,
                before: row.before,
                after: row.after,
                reason: row.reason,
            })),
            total: count ?? 0,
        });
        return completeGuarded(request, store, auth, response, new Date());
    });
}
