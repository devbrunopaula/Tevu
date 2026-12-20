import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
    attachLoadsListRealtime,
    loadsChangeMatchesTenant,
    loadsListChannelName,
    loadsListTenantFilter,
} from '../lib/loads/realtime';

const root = process.cwd();

function read(relativePath: string): string {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function readSql(relativePath: string): string {
    return read(relativePath);
}

const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';
const ownerA = '00000000-0000-4000-8000-0000000000a1';

type ChangeBinding = {
    event: string;
    schema?: string;
    table?: string;
    filter?: string;
    callback: (payload: { new?: { tenant_id?: string }; old?: { tenant_id?: string } }) => void;
};

type FakeChannel = {
    name: string;
    bindings: ChangeBinding[];
};

type FakeSession = { access_token: string; user: { id: string } } | null;

function flush(): Promise<void> {
    return new Promise((resolve) => {
        setImmediate(resolve);
    });
}

function createRealtimeFake(session: FakeSession | (() => Promise<FakeSession>)) {
    const channels: FakeChannel[] = [];
    const removed: string[] = [];
    const client = {
        auth: {
            async getSession() {
                const current = typeof session === 'function' ? await session() : session;
                return { data: { session: current } };
            },
        },
        channel(name: string) {
            const channel: FakeChannel & {
                on: (type: string, filter: Omit<ChangeBinding, 'callback'>, callback: ChangeBinding['callback']) => typeof channel;
                subscribe: (callback?: (status: string) => void) => typeof channel;
            } = {
                name,
                bindings: [],
                on(_type, filter, callback) {
                    channel.bindings.push({ ...filter, callback });
                    return channel;
                },
                subscribe(callback) {
                    callback?.('SUBSCRIBED');
                    return channel;
                },
            };
            channels.push(channel);
            return channel;
        },
        removeChannel(channel: { name: string }) {
            removed.push(channel.name);
            return Promise.resolve('ok' as const);
        },
    };

    return { client: client as unknown as SupabaseClient, channels, removed };
}

function binding(channel: FakeChannel, event: 'INSERT' | 'UPDATE' | 'DELETE'): ChangeBinding {
    const match = channel.bindings.find((item) => item.event === event);
    assert.ok(match, `${event} binding`);
    return match;
}

test('loads list channel listens on public.loads with tenant filter and removeChannel on cleanup', async () => {
    const fake = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    const refreshes: number[] = [];

    const stop = attachLoadsListRealtime({
        supabase: fake.client,
        userId: ownerA,
        tenantId: tenantA,
        onRefresh: () => {
            refreshes.push(Date.now());
        },
    });
    await flush();

    assert.equal(fake.channels.length, 1);
    assert.equal(fake.channels[0]?.name, loadsListChannelName(ownerA));
    assert.equal(loadsListTenantFilter(tenantA), `tenant_id=eq.${tenantA}`);

    for (const event of ['INSERT', 'UPDATE'] as const) {
        const match = binding(fake.channels[0]!, event);
        assert.equal(match.schema, 'public');
        assert.equal(match.table, 'loads');
        assert.equal(match.filter, `tenant_id=eq.${tenantA}`);
    }
    const deleteBinding = binding(fake.channels[0]!, 'DELETE');
    assert.equal(deleteBinding.schema, 'public');
    assert.equal(deleteBinding.table, 'loads');
    assert.equal(deleteBinding.filter, undefined);
    assert.equal(refreshes.length, 1);

    stop();
    assert.deepEqual(fake.removed, [loadsListChannelName(ownerA)]);
});

test('INSERT UPDATE and DELETE on the current tenant trigger onRefresh; other tenants are ignored', async () => {
    const fake = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    let refreshCount = 0;

    attachLoadsListRealtime({
        supabase: fake.client,
        userId: ownerA,
        tenantId: tenantA,
        onRefresh: () => {
            refreshCount += 1;
        },
    });
    await flush();
    const subscribed = refreshCount;

    binding(fake.channels[0]!, 'INSERT').callback({ new: { tenant_id: tenantB }, old: {} });
    binding(fake.channels[0]!, 'UPDATE').callback({ new: { tenant_id: tenantB }, old: { tenant_id: tenantB } });
    binding(fake.channels[0]!, 'DELETE').callback({ old: { tenant_id: tenantB } });
    assert.equal(refreshCount, subscribed);

    binding(fake.channels[0]!, 'INSERT').callback({ new: { tenant_id: tenantA }, old: {} });
    binding(fake.channels[0]!, 'UPDATE').callback({ new: { tenant_id: tenantA }, old: { tenant_id: tenantA } });
    binding(fake.channels[0]!, 'DELETE').callback({ old: { tenant_id: tenantA } });
    assert.equal(refreshCount, subscribed + 3);

    assert.equal(loadsChangeMatchesTenant(tenantA, { new: { tenant_id: tenantB } }), false);
    assert.equal(loadsChangeMatchesTenant(tenantA, { new: { tenant_id: tenantA } }), true);
});

test('loads realtime does not subscribe without tenant id or matching session', async () => {
    const signedOut = createRealtimeFake(null);
    const stop = attachLoadsListRealtime({
        supabase: signedOut.client,
        userId: ownerA,
        tenantId: tenantA,
        onRefresh: () => undefined,
    });
    await flush();
    assert.equal(signedOut.channels.length, 0);
    stop();

    const noTenant = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    attachLoadsListRealtime({
        supabase: noTenant.client,
        userId: ownerA,
        tenantId: null,
        onRefresh: () => undefined,
    });
    await flush();
    assert.equal(noTenant.channels.length, 0);

    const wrongUser = createRealtimeFake({ access_token: 'session-token', user: { id: tenantB } });
    attachLoadsListRealtime({
        supabase: wrongUser.client,
        userId: ownerA,
        tenantId: tenantA,
        onRefresh: () => undefined,
    });
    await flush();
    assert.equal(wrongUser.channels.length, 0);
});

test('loads migration idempotently publishes public.loads to supabase_realtime', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261218103000_dispatch_load_fields.sql'));
        await db.exec('CREATE PUBLICATION supabase_realtime');

        const migration = readSql('supabase/migrations/20261231210000_enable_loads_realtime.sql');
        await db.exec(migration);
        await db.exec(migration);

        const published = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_publication_tables
             WHERE pubname = 'supabase_realtime'
               AND schemaname = 'public'
               AND tablename = 'loads'`,
        );
        assert.equal(published.rows[0]?.n, 1);
    } finally {
        await db.close();
    }
});

test('dispatch board and loads page wire force-dynamic realtime refresh and initialLoads sync', () => {
    const page = read('app/(defaults)/loads/page.tsx');
    assert.match(page, /dynamic = 'force-dynamic'/);
    assert.match(page, /tenantId=\{access\.tenant\.id\}/);
    assert.match(page, /userId=\{access\.user\.id\}/);

    const board = read('components/loads/dispatch-board.tsx');
    assert.match(board, /attachLoadsListRealtime/);
    assert.match(board, /createBrowserSupabaseClient\(\)/);
    assert.match(board, /router\.refresh\(\)/);
    assert.match(board, /useEffect\(\(\) => \{\s*setRows\(loads\)/);

    const realtime = read('lib/loads/realtime.ts');
    assert.match(realtime, /Realtime drops DELETE events when a column filter is set/);
    assert.match(realtime, /table: LOADS_REALTIME_TABLE/);
});