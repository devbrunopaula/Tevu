import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { setLocale, subscribeLocale, translate } from '../i18n';
import { AccountBreadcrumb } from '../components/users/account-settings/account-breadcrumb';
import { AccountSettingsTabBar } from '../components/users/account-settings/account-settings-tab-bar';
import ComponentsUsersAccountSettingsTabs from '../components/users/account-settings/components-users-account-settings-tabs';
import { SubscriptionPanel } from '../components/users/account-settings/subscription-panel';
import ComponentsDashboardAnalytics from '../components/dashboard/components-dashboard-analytics';
import { profileFromRow } from '../lib/account/load-profile';
import { EMPTY_SUBSCRIPTION, type SubscriptionSnapshot } from '../lib/billing/subscription';
import { KNOWN_COPY_KEYS } from '../lib/i18n/known-copy';
import store from '../store';

const LOCALES = ['en', 'pt', 'es'] as const;
const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function reduxStore() {
    return 'getState' in store ? store : (store as { default: typeof store }).default;
}

function render(node: ReactNode) {
    return renderToStaticMarkup(
        createElement(AppRouterContext.Provider, { value: router as never }, createElement(Provider, { store: reduxStore() } as never, node)),
    );
}

const profile = profileFromRow(
    '00000000-0000-4000-8000-0000000000a1',
    {
        full_name: 'Ada Owner',
        display_name: 'Ada',
        email: 'ada@tevu.app',
        phone: '5551234567',
        address: '1 Main',
        city: 'Austin',
        zip_code: '78701',
        country: 'United States',
        company_name: 'Ada Freight',
        unit_number: '12',
        trailer_number: '9',
        language: 'en',
        theme: 'light',
    } as Parameters<typeof profileFromRow>[1],
    { name: 'Ada Owner', email: 'ada@tevu.app', theme: 'light', avatarUrl: null, hideLeftNav: false, language: 'en' },
    null,
);

const account = { name: 'Ada', email: 'ada@tevu.app', role: 'tenant_owner' as const, roleLabel: 'BCO Tenant Owner', avatarUrl: null };

function settings(tab: 'home' | 'preferences' | 'subscription' | 'danger-zone', editing = false) {
    return render(
        createElement(ComponentsUsersAccountSettingsTabs, {
            account,
            profile,
            initialTab: tab,
            initialEditing: editing,
            titleKey: 'settings',
            subscription: EMPTY_SUBSCRIPTION,
        }),
    );
}

test('locale files have the same non-empty keys and never name the payment provider', () => {
    const dictionaries = LOCALES.map((locale) => {
        const file = JSON.parse(readFileSync(path.join(process.cwd(), 'public/locales', `${locale}.json`), 'utf8')) as Record<string, unknown>;
        return { locale, file };
    });
    const englishKeys = Object.keys(dictionaries[0].file).sort();
    assert.ok(englishKeys.length > 100);
    for (const { locale, file } of dictionaries) {
        assert.deepEqual(Object.keys(file).sort(), englishKeys, `${locale} keys`);
        for (const key of englishKeys) {
            const value = file[key];
            assert.equal(typeof value, 'string', `${locale}.${key}`);
            assert.equal((value as string).trim().length > 0, true, `${locale}.${key} is empty`);
            assert.equal(/stripe/i.test(value as string), false, `${locale}.${key}`);
        }
    }
    for (const key of Object.values(KNOWN_COPY_KEYS)) {
        assert.equal(englishKeys.includes(key), true, key);
    }
});

test('profile, preferences, subscription, and dashboard render Portuguese and Spanish', () => {
    const billing = { ...EMPTY_SUBSCRIPTION, status: 'active' as const, planTier: 'fleet' as const, hasCustomer: true, currentPeriodEnd: '2027-02-01T00:00:00.000Z' };
    const cases: Array<{ locale: 'pt' | 'es'; home: string; preferences: string; danger: string; plan: string; dashboard: string; breadcrumb: string }> = [
        {
            locale: 'pt',
            home: 'Nome completo / legal',
            preferences: 'Posição da navegação',
            danger: 'Limpar cache',
            plan: 'Começar teste de 14 dias',
            dashboard: 'Visitas totais',
            breadcrumb: 'Usuários',
        },
        {
            locale: 'es',
            home: 'Nombre completo / legal',
            preferences: 'Posición de la navegación',
            danger: 'Vaciar caché',
            plan: 'Empezar prueba de 14 días',
            dashboard: 'Visitas totales',
            breadcrumb: 'Usuarios',
        },
    ];

    let heard = 0;
    const unsubscribe = subscribeLocale(() => {
        heard += 1;
    });
    try {
        for (const item of cases) {
            setLocale(item.locale);
            const home = settings('home');
            assert.equal(home.includes(item.home), true, item.locale);
            assert.equal(home.includes('Telefone') || home.includes('Teléfono'), true);
            assert.equal(home.includes('Full / Legal Name'), false);
            assert.equal(/stripe/i.test(home), false);

            const editing = settings('home', true);
            assert.equal(editing.includes(translate(item.locale, 'general_information')), true);
            assert.equal(editing.includes(translate(item.locale, 'save')), true);
            assert.equal(editing.includes(translate(item.locale, 'saving')), false);

            const preferences = settings('preferences');
            assert.equal(preferences.includes(item.preferences), true);
            assert.equal(preferences.includes(translate(item.locale, 'theme_light')), true);
            assert.equal(preferences.includes(translate(item.locale, 'theme_dark')), true);
            assert.equal(preferences.includes(translate(item.locale, 'theme_system')), true);
            assert.equal(preferences.includes(translate(item.locale, 'language')), true);
            assert.equal(preferences.includes(translate(item.locale, 'navbar_sticky')), true);
            assert.equal(preferences.includes(translate(item.locale, 'navbar_floating')), true);
            assert.equal(preferences.includes(translate(item.locale, 'navbar_static')), true);
            assert.equal(preferences.includes(translate(item.locale, 'router_transition')), true);
            assert.equal(preferences.includes(translate(item.locale, 'preferences_saved_ok')), false);

            const danger = settings('danger-zone');
            assert.equal(danger.includes(item.danger), true);
            assert.equal(danger.includes(translate(item.locale, 'purge_cache_description')), true);
            assert.equal(danger.includes(translate(item.locale, 'purge_cache_clear')), true);

            const plans = render(createElement(SubscriptionPanel, { subscription: EMPTY_SUBSCRIPTION, notice: null }));
            assert.equal(plans.includes(item.plan), true);
            assert.equal(plans.includes(translate(item.locale, 'plan_name_solo')), true);
            assert.equal(plans.includes(translate(item.locale, 'plan_name_fleet')), true);
            assert.equal(plans.includes(translate(item.locale, 'plan_name_enterprise')), true);
            assert.equal(plans.includes(translate(item.locale, 'manage_billing')), true);
            assert.equal(/stripe/i.test(plans), false);

            const active = render(createElement(SubscriptionPanel, { subscription: billing satisfies SubscriptionSnapshot, notice: { tone: 'success', message: 'Checkout finished. Your plan updates here once billing is confirmed.' } }));
            assert.equal(active.includes(translate(item.locale, 'billing_notice_success')), true);
            assert.equal(active.includes(translate(item.locale, 'status_active')), true);
            assert.equal(/stripe/i.test(active), false);

            const dashboard = render(createElement(ComponentsDashboardAnalytics, { showBreadcrumb: true }));
            assert.equal(dashboard.includes(item.dashboard), true);
            assert.equal(dashboard.includes(translate(item.locale, 'dash_statistics')), true);
            assert.equal(dashboard.includes(translate(item.locale, 'dashboard')), true);

            const tabs = render(createElement(AccountSettingsTabBar, { role: 'tenant_owner', active: 'home', onSelect: () => {} }));
            const order = ['account_tab_home', 'account_tab_payment_details', 'account_tab_subscription', 'account_tab_preferences', 'account_tab_security', 'account_tab_danger_zone'].map((key) => translate(item.locale, key));
            let cursor = -1;
            for (const label of order) {
                const index = tabs.indexOf(label);
                assert.ok(index > cursor, `${item.locale} ${label}`);
                cursor = index;
            }

            const crumb = render(createElement(AccountBreadcrumb, { current: 'profile' }));
            assert.equal(crumb.includes(item.breadcrumb), true);
            assert.equal(crumb.includes(translate(item.locale, 'profile')), true);
        }
        assert.ok(heard >= cases.length);
    } finally {
        unsubscribe();
        setLocale('en');
    }
});

test('switching locale updates the same screen without a reload', () => {
    setLocale('en');
    const english = settings('preferences');
    assert.equal(english.includes('Navigation Position'), true);
    assert.equal(english.includes('Sticky'), true);

    setLocale('es');
    const spanish = settings('preferences');
    assert.equal(spanish.includes('Posición de la navegación'), true);
    assert.equal(spanish.includes('Fija'), true);
    assert.equal(spanish.includes('Navigation Position'), false);

    setLocale('pt');
    const portuguese = settings('home');
    assert.equal(portuguese.includes('Nome completo / legal'), true);
    assert.equal(portuguese.includes('Cidade'), true);

    setLocale('en');
    const restored = settings('home');
    assert.equal(restored.includes('Full / Legal Name'), true);
    assert.equal(restored.includes('City'), true);
    assert.equal(restored.includes('Nome completo / legal'), false);
});
