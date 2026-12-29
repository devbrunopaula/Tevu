'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from '@/lib/ui/toast';
import type { TenantIntegrationPublic } from '@/lib/integrations/store';
import { DEFAULT_MOTIVE_SYNC_SETTINGS, type MotiveSyncSettings } from '@/lib/integrations/sync-settings';
import { MotiveDataPermissionsCard } from '@/components/settings/marketplace/motive-data-permissions';
import { MotiveNeedsReview, type MotiveReviewRow } from '@/components/settings/marketplace/motive-needs-review';
import type { IntegrationSyncLogSnapshot } from '@/lib/integrations/store';
import { drivingPeriodsScopeGranted, syncToggleFeedMessage } from '@/lib/integrations/motive/permissions';

type MotiveDetailProps = {
    connection: TenantIntegrationPublic | null;
    canManage: boolean;
    motiveConfigured: boolean;
    reviews?: MotiveReviewRow[];
    syncLogsByFeed?: Record<string, IntegrationSyncLogSnapshot>;
};

function formatSyncedAt(value: string | null): string {
    if (!value) {
        return 'Never';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return 'Never';
    }
    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function MotiveDetail({ connection, canManage, motiveConfigured, reviews = [], syncLogsByFeed = {} }: MotiveDetailProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const tab = searchParams.get('tab') === 'configuration' ? 'configuration' : 'overview';
    const connected = connection?.status === 'connected' || connection?.status === 'needs_reauth';
    const [settings, setSettings] = useState<MotiveSyncSettings>(connection?.syncSettings ?? DEFAULT_MOTIVE_SYNC_SETTINGS);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const connectedFlag = searchParams.get('connected');
        const error = searchParams.get('error');
        if (connectedFlag === '1') {
            toast.success('Motive connected');
        } else if (error === 'not_configured') {
            toast.error("Motive isn't configured yet");
        } else if (error === 'invalid_scope') {
            toast.error('Motive rejected the requested scopes. Check MOTIVE_SCOPES.');
        } else if (error) {
            toast.error('Could not connect Motive.');
        }
    }, [searchParams]);

    useEffect(() => {
        if (connection?.status === 'needs_reauth') {
            toast.error('Motive needs to be reconnected.');
        }
    }, [connection?.status]);

    const scopes = useMemo(() => connection?.scopes ?? [], [connection]);

    const connect = async () => {
        if (!canManage) {
            toast.error('Only the company owner can connect Motive.');
            return;
        }
        if (!motiveConfigured) {
            toast.error("Motive isn't configured yet");
            return;
        }
        window.location.href = '/api/integrations/motive/connect';
    };

    const disconnect = async () => {
        if (!canManage) {
            toast.error('Only the company owner can disconnect Motive.');
            return;
        }
        if (!window.confirm('Disconnect Motive from this company?')) {
            return;
        }
        setBusy(true);
        const response = await fetch('/api/integrations/motive/disconnect', { method: 'POST' });
        setBusy(false);
        if (!response.ok) {
            toast.error('Could not disconnect Motive.');
            return;
        }
        toast.success('Motive disconnected');
        router.refresh();
    };

    const save = async () => {
        if (!canManage) {
            toast.error('Only the company owner can save configuration.');
            return;
        }
        setBusy(true);
        const response = await fetch('/api/integrations/motive/settings', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(settings),
        });
        setBusy(false);
        if (!response.ok) {
            toast.error('Could not save configuration.');
            return;
        }
        toast.success('Configuration saved');
        router.refresh();
    };

    const syncNow = async () => {
        if (!canManage) {
            toast.error('Only the company owner can sync Motive.');
            return;
        }
        setBusy(true);
        const response = await fetch('/api/integrations/motive/sync', { method: 'POST' });
        setBusy(false);
        if (response.status === 409) {
            toast.error('Motive needs to be reconnected.');
            router.refresh();
            return;
        }
        if (!response.ok) {
            toast.error('Could not sync Motive.');
            return;
        }
        toast.success('Motive sync finished');
        router.refresh();
    };

    return (
        <div className="-mt-5 pt-[10px] sm:-mt-6 xl:-mt-6" data-motive-detail>
            <Link href="/settings/marketplace" className="tevu-page-back !mb-[10px]">
                ← Back to Marketplace
            </Link>

            <div className="flex flex-col gap-4 rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726] sm:flex-row sm:items-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-[16px] bg-[#001c56] text-[30px] font-extrabold text-white">M</span>
                <div className="min-w-0 flex-1">
                    <h1 className="text-[24px] font-bold text-[#0e1726] dark:text-white-light">Motive</h1>
                    <div className="mt-2 flex flex-wrap gap-2">
                        <span className="rounded-full bg-[#eaf3ff] px-[10px] py-1 text-[11px] font-bold text-[#2889fe]">ELD & Telematics</span>
                        {connection?.status === 'needs_reauth' ? (
                            <span className="rounded-full bg-[#fff1f1] px-[10px] py-1 text-[11px] font-bold text-[#e7515a]">Needs attention</span>
                        ) : connected ? (
                            <span className="rounded-full bg-[#e3f8ee] px-[10px] py-1 text-[11px] font-bold text-[#0e9f6e]">Connected</span>
                        ) : (
                            <span className="rounded-full bg-[#f1f5fb] px-[10px] py-1 text-[11px] font-bold text-[#001c56]">OAuth 2.0 · Read-Only</span>
                        )}
                    </div>
                </div>
                {connected ? (
                    <button type="button" className="btn btn-primary" disabled={busy || !canManage} onClick={() => void syncNow()}>
                        Sync Now
                    </button>
                ) : (
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void connect()}>
                        Connect with Motive
                    </button>
                )}
            </div>

            <div className="mt-4 flex gap-1">
                <Link
                    href="/settings/marketplace/motive"
                    className={`border-b-2 px-1 pb-2 pt-1 text-[14px] ${tab === 'overview' ? 'border-[#2889fe] font-bold text-[#2889fe]' : 'border-transparent font-semibold text-[#888ea8]'}`}
                >
                    Overview
                </Link>
                <Link
                    href="/settings/marketplace/motive?tab=configuration"
                    className={`border-b-2 px-1 pb-2 pt-1 text-[14px] ${tab === 'configuration' ? 'border-[#2889fe] font-bold text-[#2889fe]' : 'border-transparent font-semibold text-[#888ea8]'}`}
                >
                    Configuration
                </Link>
            </div>
            <div className="h-px bg-[#e6eaf2] dark:bg-[#253b5c]" />

            {tab === 'overview' ? <OverviewTab /> : null}
            {tab === 'configuration' ? (
                <ConfigurationTab
                    connected={connected}
                    connection={connection}
                    scopes={scopes}
                    settings={settings}
                    canManage={canManage}
                    busy={busy}
                    onSettings={setSettings}
                    onConnect={() => void connect()}
                    onDisconnect={() => void disconnect()}
                    onSave={() => void save()}
                    reviews={reviews}
                    syncLogsByFeed={syncLogsByFeed}
                />
            ) : null}
        </div>
    );
}

function OverviewTab() {
    return (
        <div className="mt-4 flex flex-col gap-4 lg:flex-row">
            <div className="flex min-w-0 flex-1 flex-col gap-4">
                <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">About Motive</h2>
                    <p className="mt-3 text-[13px] text-[#515365] dark:text-white-dark">
                        Motive is an official Developer API integration for fleet telematics. Tevu connects through OAuth 2.0 and reads company, vehicle, mileage, and fuel data without scraping.
                    </p>
                    <p className="mt-3 text-[12px] font-bold text-[#888ea8]">Who it&apos;s for</p>
                    <p className="text-[14px] font-semibold text-[#001c56] dark:text-white-light">Own-authority owner-operators and fleets</p>
                </section>
                <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">What Syncs Into Tevu</h2>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <SyncFeature n="1" title="Vehicles & Odometers" body="Truck profiles, unit numbers, and odometer readings" />
                        <SyncFeature n="2" title="IFTA State Mileage & Trips" body="State mileage and trip summaries for IFTA" />
                        <SyncFeature n="3" title="Fuel Purchases" body="Diesel and DEF purchases with gallons and price" />
                        <SyncFeature n="4" title="Drivers, Locations, and HOS" body="Driver matching, live truck positions, and remaining hours" />
                        <SyncFeature n="5" title="DVIR and Fault Codes" body="Inspection reports and engine fault alerts" />
                    </div>
                </section>
            </div>
            <aside className="w-full shrink-0 rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726] lg:w-[320px]">
                <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Security & Access</h2>
                <SecurityItem title="Tenant-scoped RLS" body="Every connection is isolated by tenant_id with PostgreSQL Row-Level Security." />
                <SecurityItem title="Encrypted OAuth tokens" body="Access and refresh tokens are stored encrypted on the server and refreshed automatically." />
                <SecurityItem title="Account visibility" body="Hidden from leased-on BCO accounts. Shown only to full independent owner-operators." />
            </aside>
        </div>
    );
}

function SyncFeature({ n, title, body, comingSoon }: { n: string; title: string; body: string; comingSoon?: boolean }) {
    return (
        <div className="rounded-[10px] bg-[#f7f9fc] px-[14px] py-3 dark:bg-[#1b2e4b]">
            <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[#eaf3ff] text-[12px] font-bold text-[#2889fe]">{n}</span>
                {comingSoon ? <span className="rounded-full bg-[#eef1f6] px-2 py-[2px] text-[10px] font-bold text-[#6b7289]">Coming Soon</span> : null}
            </div>
            <p className="mt-1.5 text-[13px] font-bold text-[#0e1726] dark:text-white-light">{title}</p>
            <p className="text-[12px] text-[#515365] dark:text-white-dark">{body}</p>
        </div>
    );
}

function SecurityItem({ title, body }: { title: string; body: string }) {
    return (
        <div className="mt-3">
            <p className="text-[13px] font-bold text-[#001c56] dark:text-white-light">{title}</p>
            <p className="text-[12px] text-[#515365] dark:text-white-dark">{body}</p>
        </div>
    );
}

function ConfigurationTab({
    connected,
    connection,
    scopes,
    settings,
    canManage,
    busy,
    onSettings,
    onConnect,
    onDisconnect,
    onSave,
    reviews,
    syncLogsByFeed,
}: {
    connected: boolean;
    connection: TenantIntegrationPublic | null;
    scopes: string[];
    settings: MotiveSyncSettings;
    canManage: boolean;
    busy: boolean;
    onSettings: (next: MotiveSyncSettings) => void;
    onConnect: () => void;
    onDisconnect: () => void;
    onSave: () => void;
    reviews: MotiveReviewRow[];
    syncLogsByFeed: Record<string, IntegrationSyncLogSnapshot>;
}) {
    const feedStatus = connection?.feedStatus ?? {};
    const drivingPeriodsAvailable = drivingPeriodsScopeGranted(scopes);
    const logsByFeed = Object.fromEntries(
        Object.entries(syncLogsByFeed).map(([feed, row]) => [
            feed,
            {
                status: row.status,
                recordsUpserted: row.recordsUpserted,
                finishedAt: row.finishedAt,
            },
        ]),
    );
    return (
        <div className="mt-4 flex flex-col gap-4">
            <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <p className="text-[12px] font-semibold text-[#888ea8]">Motive connection</p>
                        <p className="text-[15px] font-bold text-[#0e1726] dark:text-white-light">{connection?.externalCompanyName ?? '—'}</p>
                    </div>
                    <span
                        className={`w-fit rounded-full px-[10px] py-1 text-[11px] font-bold ${
                            connection?.status === 'needs_reauth' ? 'bg-[#fff1f1] text-[#e7515a]' : connected ? 'bg-[#e3f8ee] text-[#0e9f6e]' : 'bg-[#eef1f6] text-[#6b7289]'
                        }`}
                    >
                        {connection?.status === 'needs_reauth' ? 'Needs attention' : connected ? 'Connected' : 'Not connected'}
                    </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-[10px]">
                    <button type="button" className="rounded-[8px] border border-[#d5dce8] px-4 py-[10px] text-[13px] font-bold text-[#001c56] dark:text-white-light" disabled={busy || !canManage} onClick={onConnect}>
                        {connected ? 'Reconnect' : 'Connect'}
                    </button>
                    {connected ? (
                        <button type="button" className="rounded-[8px] border border-[#f3c7cb] px-4 py-[10px] text-[13px] font-bold text-[#e7515a]" disabled={busy || !canManage} onClick={onDisconnect}>
                            Disconnect
                        </button>
                    ) : null}
                </div>
            </section>

            <MotiveDataPermissionsCard
                scopes={scopes}
                connectionStatus={connection?.status ?? 'disconnected'}
                feedStatus={feedStatus}
                logsByFeed={logsByFeed}
                lastCheckedAt={connection?.lastSyncedAt ?? null}
            />

            <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Data Sync Settings</h2>
                {connection?.status === 'needs_reauth' ? (
                    <p className="mt-3 text-[13px] font-semibold text-[#e7515a]">Motive needs to be reconnected before the next sync.</p>
                ) : null}
                <ToggleRow
                    title="Vehicles & Equipment"
                    body="Import trucks, unit numbers, and odometers"
                    checked={settings.vehicles}
                    disabled={!canManage}
                    status={feedStatus.vehicles}
                    onChange={(vehicles) => onSettings({ ...settings, vehicles })}
                />
                <ToggleRow
                    title="Drivers"
                    body="Match Motive drivers to Tevu by email, then username or phone"
                    checked={settings.drivers}
                    disabled={!canManage}
                    status={feedStatus.drivers}
                    onChange={(drivers) => onSettings({ ...settings, drivers })}
                />
                <ToggleRow
                    title="Live Vehicle Locations"
                    body="Last GPS, speed, heading, and current driver"
                    checked={settings.locations}
                    disabled={!canManage}
                    status={feedStatus.locations}
                    onChange={(locations) => onSettings({ ...settings, locations })}
                />
                <ToggleRow
                    title="IFTA State Mileage & Trips"
                    body="Import state mileage, trips, and location history"
                    checked={settings.ifta}
                    disabled={!canManage}
                    status={feedStatus.ifta}
                    onChange={(ifta) => onSettings({ ...settings, ifta })}
                />
                <ToggleRow
                    title="Fuel Purchases"
                    body="Import diesel and DEF purchases"
                    checked={settings.fuel}
                    disabled={!canManage}
                    status={feedStatus.fuel}
                    onChange={(fuel) => onSettings({ ...settings, fuel })}
                />
                <ToggleRow
                    title="HOS Driving Periods"
                    body="Driving periods and remaining drive, shift, and cycle hours"
                    checked={settings.hos}
                    disabled={!canManage || !drivingPeriodsAvailable}
                    unavailableNote={drivingPeriodsAvailable ? undefined : 'Not available from Motive yet'}
                    status={feedStatus.hos}
                    onChange={(hos) => onSettings({ ...settings, hos })}
                />
                <ToggleRow
                    title="DVIR Inspection Reports"
                    body="Import inspections and flag defects"
                    checked={settings.dvir}
                    disabled={!canManage}
                    status={feedStatus.dvir}
                    onChange={(dvir) => onSettings({ ...settings, dvir })}
                />
                <ToggleRow
                    title="Engine Fault Codes"
                    body="Import open fault codes as maintenance alerts"
                    checked={settings.faults}
                    disabled={!canManage}
                    status={feedStatus.faults}
                    onChange={(faults) => onSettings({ ...settings, faults })}
                />
                <div className="mt-3 flex flex-wrap gap-6">
                    <label className="flex flex-col gap-1.5">
                        <span className="text-[12px] font-semibold text-[#888ea8]">Sync Frequency</span>
                        <select
                            className="form-select min-w-[220px]"
                            value={settings.frequency}
                            disabled={!canManage}
                            onChange={(event) => onSettings({ ...settings, frequency: event.target.value === 'manual' ? 'manual' : 'scheduled' })}
                        >
                            <option value="scheduled">Scheduled</option>
                            <option value="manual">Manual</option>
                        </select>
                    </label>
                    <div>
                        <p className="text-[12px] font-semibold text-[#888ea8]">Last Synced</p>
                        <p className="mt-1.5 text-[13px] font-semibold text-[#0e1726] dark:text-white-light">{formatSyncedAt(connection?.lastSyncedAt ?? null)}</p>
                    </div>
                </div>
                <div className="mt-4 flex justify-end">
                    <button type="button" className="btn btn-primary" disabled={busy || !canManage || !connected} onClick={onSave}>
                        Save Configuration
                    </button>
                </div>
            </section>
            <MotiveNeedsReview rows={reviews} canManage={canManage} />
        </div>
    );
}

function ToggleRow({
    title,
    body,
    checked,
    disabled,
    unavailableNote,
    status,
    onChange,
}: {
    title: string;
    body: string;
    checked: boolean;
    disabled?: boolean;
    unavailableNote?: string;
    status?: 'ok' | 'not_authorized' | 'not_in_plan' | 'error';
    onChange: (next: boolean) => void;
}) {
    const feedMessage = syncToggleFeedMessage(status);
    return (
        <div className="flex items-center gap-3 border-b border-[#eef1f6] py-[10px] last:border-b-0 dark:border-[#253b5c]">
            <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold text-[#0e1726] dark:text-white-light">
                    {title}
                    {feedMessage ? (
                        <span
                            className={`ml-2 rounded-full px-2 py-[2px] text-[10px] font-bold ${
                                feedMessage.tone === 'amber' ? 'bg-[#fff7e8] text-[#e2a03f]' : 'bg-[#fff1f1] text-[#e7515a]'
                            }`}
                        >
                            {feedMessage.label}
                        </span>
                    ) : null}
                </p>
                <p className="text-[12px] text-[#888ea8]">{body}</p>
                {unavailableNote ? <p className="mt-1 text-[11px] font-semibold text-[#888ea8]">{unavailableNote}</p> : null}
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                disabled={disabled}
                className={`relative h-[22px] w-10 rounded-full ${checked ? 'bg-[#2889fe]' : 'bg-[#d0d5dd]'} disabled:opacity-60`}
                onClick={() => onChange(!checked)}
            >
                <span className={`absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white ${checked ? 'left-[20px]' : 'left-[2px]'}`} />
            </button>
        </div>
    );
}
