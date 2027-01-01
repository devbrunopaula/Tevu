import { handleReportsSummary } from '@/lib/reports/api-handlers';
import { SupabaseReportsStore } from '@/lib/reports/api-store';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(() => handleReportsSummary(request, serviceApiStore(), new SupabaseReportsStore()));
}
