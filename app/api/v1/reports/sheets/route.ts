import { handleReportsSheets } from '@/lib/reports/api-handlers';
import { SupabaseReportsStore } from '@/lib/reports/api-store';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(() => handleReportsSheets(request, serviceApiStore(), new SupabaseReportsStore()));
}
