import { ReportsBoard } from '@/components/reports/reports-board';
import { ReportsPrintView } from '@/components/reports/reports-print-view';
import Header from '@/components/layouts/header';
import Sidebar from '@/components/layouts/sidebar';
import { REPORTS_VISUAL_TENANT_ID, REPORTS_VISUAL_USER_ID, reportsVisualSnapshot } from '@/lib/reports/visual-fixture';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import store from '@/store/index';
import { openSidebar, toggleSidebar } from '@/store/themeConfigSlice';

const router: AppRouterInstance = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};
const owner = {
    name: 'Ada Owner',
    email: 'ada@tevu.app',
    role: 'tenant_owner' as const,
    roleLabel: 'Tenant Owner',
    avatarUrl: null,
};

const params = new URLSearchParams(window.location.search);
const view = params.get('view') ?? 'overview';
const mobile = window.innerWidth < 768;
const shellClass = mobile ? 'collapsible-vertical ltr full' : 'toggle-sidebar collapsible-vertical ltr full';
if (!mobile) {
    store.dispatch(openSidebar());
    if (!store.getState().themeConfig.sidebar) {
        store.dispatch(toggleSidebar());
    }
}
const search: Record<string, string> = { year: '2026', period: 'year', week: '2026-12-21' };
if (view === 'settlements') {
    search.tab = 'settlements';
    search.sheet = 'annual';
}
const snapshot = reportsVisualSnapshot(search);
const root = document.getElementById('root');
if (!root) {
    throw new Error('Missing #root');
}

createRoot(root).render(
    <PathnameContext.Provider value={view === 'print' ? '/reports/print' : '/reports'}>
        <AppRouterContext.Provider value={router}>
            <Provider store={store}>
                <div className={`${shellClass} main-section relative min-h-screen w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased`}>
                    <div className="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
                        <Sidebar account={owner} />
                        <div className="main-content flex min-h-screen min-w-0 max-w-full flex-col">
                            <Header account={owner} trial={null} userId={REPORTS_VISUAL_USER_ID} />
                            <div className="min-w-0 max-w-full px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6">
                                {view === 'print' ? (
                                    <ReportsPrintView snapshot={snapshot} logoUrl={null} />
                                ) : (
                                    <ReportsBoard snapshot={snapshot} userId={REPORTS_VISUAL_USER_ID} tenantId={REPORTS_VISUAL_TENANT_ID} />
                                )}
                            </div>
                            <div className="mt-auto p-6 pt-0 text-center dark:text-white-dark">© 2026 Tevu. All rights reserved.</div>
                        </div>
                    </div>
                </div>
            </Provider>
        </AppRouterContext.Provider>
    </PathnameContext.Provider>,
);
