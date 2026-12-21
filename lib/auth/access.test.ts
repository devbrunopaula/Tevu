import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideAccess, isPublicPath } from './access';

test('/api/documents/scan bypasses middleware redirect for Bearer-authenticated mobile requests', () => {
    assert.equal(isPublicPath('/api/documents/scan'), true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/documents/scan' }).allow, true);
});