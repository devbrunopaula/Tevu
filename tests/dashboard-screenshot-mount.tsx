import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import ComponentsDashboardFleetOverview from '@/components/dashboard/components-dashboard-fleet-overview';
import type { FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import store from '@/store';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

declare global {
    interface Window {
        __FLEET_DASHBOARD_METRICS__?: FleetOverviewMetrics;
    }
}

const rootEl = document.getElementById('root');
const metrics = window.__FLEET_DASHBOARD_METRICS__;
if (!rootEl || !metrics) {
    throw new Error('dashboard screenshot mount missing #root or metrics');
}

const reduxStore = 'getState' in store ? store : (store as { default: typeof store }).default;

createRoot(rootEl).render(
    createElement(
        AppRouterContext.Provider,
        { value: router as never },
        createElement(Provider, { store: reduxStore } as never, createElement(ComponentsDashboardFleetOverview, { metrics, showBreadcrumb: false })),
    ),
);