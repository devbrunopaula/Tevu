import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = process.cwd();

function read(relativePath: string): string {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('deleteLoads action scopes deletes to active carrier and owner role', () => {
    const actions = read('app/(defaults)/loads/actions.ts');
    assert.match(actions, /export async function deleteLoads\(ids: string\[\]\)/);
    assert.match(actions, /requireDeleteLoadsAccess/);
    assert.match(actions, /access\.role !== 'platform_super_admin'/);
    assert.match(actions, /\.eq\('tenant_id', access\.tenantId\)/);
    assert.match(actions, /\.in\('id', unique\)/);
    assert.match(actions, /access\.role !== 'tenant_owner'/);
});

test('delete confirmation modal uses Bruno copy and Confirm/Cancel', () => {
    const modal = read('components/loads/delete-loads-confirm-modal.tsx');
    assert.match(modal, /Are you sure you want to delete this load\?/);
    assert.match(modal, /Are you sure you want to delete \$\{state\.ids\.length\} selected loads\?/);
    assert.match(modal, /Cancel/);
    assert.match(modal, /Confirm/);
    assert.match(modal, /TevuLoader/);
    assert.match(modal, /@headlessui\/react/);
});

test('dispatch board delete trash buttons have no Tippy hover tooltips', () => {
    const board = read('components/loads/dispatch-board.tsx');
    assert.doesNotMatch(board, /@tippyjs\/react/);
    assert.doesNotMatch(board, /<Tippy/);
    const toolbarTrash = board.match(/data-loads-toolbar-action="delete-selected"[\s\S]{0,600}/);
    assert.ok(toolbarTrash, 'toolbar delete-selected button');
    assert.doesNotMatch(toolbarTrash![0], /<Tippy/);
    const rowTrash = board.match(/aria-label="Delete load"[\s\S]{0,400}/);
    assert.ok(rowTrash, 'per-row delete button');
    assert.doesNotMatch(rowTrash![0], /<Tippy/);
});

test('dispatch board wires DataTable selection, hover status, actions, and toolbar trash', () => {
    const board = read('components/loads/dispatch-board.tsx');
    assert.match(board, /from 'mantine-datatable'/);
    assert.match(board, /@mantine\/core\/styles\.layer\.css/);
    assert.match(board, /mantine-datatable\/styles\.layer\.css/);
    assert.doesNotMatch(board, /mantine-datatable\/styles\.css/);
    assert.match(board, /selectedRecords=\{selectedRecords\}/);
    assert.match(board, /onSelectedRecordsChange=\{setSelectedRecords\}/);
    assert.match(board, /LoadStatusBadge/);
    assert.doesNotMatch(board, /IconHorizontalDots/);
    assert.match(board, /title: 'Actions'/);
    assert.match(board, /DeleteLoadsConfirmModal/);
    assert.match(board, /data-loads-toolbar-action="delete-selected"/);
    assert.match(board, /disabled=\{bulkTrashDisabled\}/);
    assert.match(board, /deleteLoads\(/);
    assert.match(board, /openSingleDelete/);
    assert.match(board, /stopRowNav/);
    assert.doesNotMatch(board, /Delete Selected/);
});

test('load status hover tones map to Vristo text utility classes', () => {
    const dispatch = read('lib/loads/dispatch.ts');
    assert.match(dispatch, /loadStatusTextClass/);
    assert.match(dispatch, /text-primary/);
    assert.match(dispatch, /text-success/);
});