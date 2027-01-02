import { APP_VERSION } from '@/lib/app-version';
import { fingerprintError, redactErrorText } from '@/lib/errors/redact';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export type AppErrorSource = 'server' | 'client' | 'api' | 'edge';

export type LogAppErrorInput = {
    tenantId?: string | null;
    userId?: string | null;
    source: AppErrorSource;
    route?: string | null;
    httpMethod?: string | null;
    statusCode?: number | null;
    errorName?: string | null;
    message?: string | null;
    stack?: string | null;
    requestId: string;
    userAgent?: string | null;
    device?: string | null;
    browser?: string | null;
    context?: Record<string, unknown>;
};

export async function logAppError(input: LogAppErrorInput): Promise<string | null> {
    try {
        const client = createServiceRoleClient();
        const message = redactErrorText(input.message);
        const { data, error } = await client.rpc('log_app_error', {
            p_tenant_id: input.tenantId ?? null,
            p_user_id: input.userId ?? null,
            p_source: input.source,
            p_route: input.route ?? null,
            p_http_method: input.httpMethod ?? null,
            p_status_code: input.statusCode ?? null,
            p_error_name: input.errorName ?? null,
            p_message: message,
            p_stack: input.source === 'client' ? null : input.stack ?? null,
            p_request_id: input.requestId,
            p_app_version: APP_VERSION,
            p_user_agent: input.userAgent ?? null,
            p_device: input.device ?? null,
            p_browser: input.browser ?? null,
            p_fingerprint: fingerprintError({ name: input.errorName, route: input.route, message }),
            p_context: input.context ?? {},
        });
        if (error) {
            return null;
        }
        return typeof data === 'string' ? data : null;
    } catch {
        return null;
    }
}
