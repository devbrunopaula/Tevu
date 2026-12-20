import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { AuthPasswordField, togglePasswordVisible } from '../components/auth/auth-field';
import LoginForm from '../components/auth/login-form';
import ResetPasswordForm from '../components/auth/reset-password-form';
import SignupForm from '../components/auth/signup-form';
import { setLocale } from '../i18n';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function render(node: ReactNode) {
    return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, node));
}

const field = {
    id: 'password',
    label: 'Password',
    placeholder: 'Enter Password',
    autoComplete: 'current-password',
    value: 'Secret123!',
    onChange() {},
};

test('password visibility flips between hidden and revealed', () => {
    assert.equal(togglePasswordVisible(false), true);
    assert.equal(togglePasswordVisible(true), false);
    assert.match(read('components/auth/auth-field.tsx'), /setVisible\(togglePasswordVisible\)/);
    assert.match(read('components/icon/icon-eye.tsx'), /strokeWidth="1\.5"/);
    assert.match(read('components/icon/icon-eye-off.tsx'), /strokeWidth="1\.5"/);

    const hidden = render(createElement(AuthPasswordField, field));
    assert.match(hidden, /type="password"/);
    assert.match(hidden, /type="button"/);
    assert.doesNotMatch(hidden, /type="submit"/);
    assert.match(hidden, /aria-label="Show password"/);
    assert.match(hidden, /aria-pressed="false"/);
    assert.match(hidden, /pe-10/);
    assert.match(hidden, /pr-10/);
    assert.match(hidden, /M3\.27489 15\.2957/);
    assert.doesNotMatch(hidden, /M2 2L22 22/);
    assert.match(hidden, /start-4/);

    const revealed = render(createElement(AuthPasswordField, { ...field, defaultVisible: true }));
    assert.match(revealed, /type="text"/);
    assert.doesNotMatch(revealed, /type="password"/);
    assert.match(revealed, /type="button"/);
    assert.match(revealed, /aria-label="Hide password"/);
    assert.match(revealed, /aria-pressed="true"/);
    assert.match(revealed, /M2 2L22 22/);
    assert.doesNotMatch(revealed, /M3\.27489 15\.2957/);

    const invalid = render(createElement(AuthPasswordField, { ...field, error: 'Too short' }));
    const toggleAt = invalid.indexOf('aria-label="Show password"');
    const alertAt = invalid.indexOf('role="alert"');
    assert.ok(toggleAt > -1 && alertAt > toggleAt);
    assert.match(invalid, /Too short/);
    assert.match(invalid, /border-danger/);
    assert.match(invalid, /aria-invalid="true"/);
});

test('sign in and sign up password fields include the visibility toggle', () => {
    setLocale('en');
    const loginSource = read('components/auth/login-form.tsx');
    const signupSource = read('components/auth/signup-form.tsx');
    const resetSource = read('components/auth/reset-password-form.tsx');
    assert.match(loginSource, /AuthPasswordField/);
    assert.match(signupSource, /AuthPasswordField/);
    assert.match(resetSource, /AuthPasswordField/);
    assert.match(loginSource, /sign_in_with_passkey/);
    assert.match(loginSource, /id="email"/);
    assert.match(signupSource, /termsAccepted/);

    const login = render(createElement(LoginForm, { nextPath: null, callbackError: null }));
    assert.match(login, /type="password"/);
    assert.match(login, /type="button"/);
    assert.match(login, /aria-label="Show password"/);
    assert.match(login, /aria-pressed="false"/);
    assert.match(login, /Sign in with Face ID \/ Passkey/);
    assert.equal((login.match(/aria-label="Show password"/g) ?? []).length, 1);

    const signup = render(createElement(SignupForm));
    assert.match(signup, /type="password"/);
    assert.match(signup, /type="button"/);
    assert.match(signup, /aria-label="Show password"/);
    assert.match(signup, /aria-pressed="false"/);
    assert.match(signup, /Create Password/);
    assert.equal((signup.match(/aria-label="Show password"/g) ?? []).length, 1);

    const reset = render(createElement(ResetPasswordForm));
    assert.match(reset, /type="password"/);
    assert.match(reset, /aria-label="Show password"/);
    assert.match(reset, /aria-pressed="false"/);
    assert.match(reset, /New password/);
    assert.equal((reset.match(/aria-label="Show password"/g) ?? []).length, 1);
});
