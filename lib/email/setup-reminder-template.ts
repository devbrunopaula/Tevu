import { absoluteAppUrl, resolveAppOrigin } from '@/lib/email/app-origin';
import { firstPendingChecklistHref } from '@/lib/onboarding/checklist';

export type SetupReminderTemplateInput = {
    recipientEmail: string;
    pendingItemLabels: string[];
    pendingItemKeys: string[];
    ctaHref?: string;
    unsubscribeHref: string;
};

const LOCKUP_PATH = '/brand/tevu-logo/tevu-horizontal-lockup-for-light-backgrounds-transparent.png';

export function renderSetupReminderEmailSubject(): string {
    return 'Finish setting up your Tevu account';
}

export function renderSetupReminderEmailHtml(input: SetupReminderTemplateInput): string {
    const ctaPath = input.ctaHref ?? firstPendingChecklistHref(input.pendingItemKeys);
    const ctaUrl = absoluteAppUrl(ctaPath);
    const logoUrl = `${resolveAppOrigin()}${LOCKUP_PATH}`;
    const listItems = input.pendingItemLabels
        .map(
            (label) =>
                `<li style="margin: 0 0 8px; font-size: 15px; line-height: 1.45; color: #0e1726;">${escapeHtml(label)}</li>`,
        )
        .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(renderSetupReminderEmailSubject())}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f1f5f9;">
        <tr>
            <td align="center" style="padding: 32px 16px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 520px; background-color: #ffffff; border-radius: 12px; border: 1px solid #e0e6ed;">
                    <tr>
                        <td style="padding: 28px 28px 12px; font-family: Helvetica, Arial, sans-serif;">
                            <img src="${logoUrl}" width="168" height="40" alt="Tevu" style="display: block; height: 40px; width: auto; max-width: 168px;" />
                        </td>
                    </tr>
                    <tr>
                        <td style="padding: 8px 28px 8px; font-family: Helvetica, Arial, sans-serif;">
                            <h1 style="margin: 0 0 12px; font-size: 22px; font-weight: 700; color: #0e1726; line-height: 1.3;">Finish setting up your Tevu account</h1>
                            <p style="margin: 0 0 16px; font-size: 15px; line-height: 1.5; color: #506690;">
                                You still have optional setup steps waiting for <strong style="color: #0e1726;">${escapeHtml(input.recipientEmail)}</strong>:
                            </p>
                            <ul style="margin: 0 0 20px 20px; padding: 0;">
                                ${listItems}
                            </ul>
                            <table role="presentation" cellpadding="0" cellspacing="0" style="margin: 0 0 20px;">
                                <tr>
                                    <td align="center" style="border-radius: 8px; background-color: #2889fe;">
                                        <a href="${escapeHtml(ctaUrl)}" style="display: inline-block; padding: 12px 22px; font-family: Helvetica, Arial, sans-serif; font-size: 15px; font-weight: 700; color: #ffffff; text-decoration: none;">Continue setup</a>
                                    </td>
                                </tr>
                            </table>
                            <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #888ea8;">
                                <a href="${escapeHtml(input.unsubscribeHref)}" style="color: #2889fe; text-decoration: underline;">Unsubscribe</a> from setup reminder emails. You can still finish setup from the app.
                            </p>
                        </td>
                    </tr>
                    <tr>
                        <td align="center" style="padding: 20px 24px 24px; font-family: Helvetica, Arial, sans-serif; font-size: 11px; line-height: 1.4; color: #888ea8; text-align: center;">
                            © 2027 Tevu
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`;
}

export function renderSetupReminderEmailText(input: SetupReminderTemplateInput): string {
    const ctaPath = input.ctaHref ?? firstPendingChecklistHref(input.pendingItemKeys);
    const lines = [
        'Finish setting up your Tevu account',
        '',
        `Still pending for ${input.recipientEmail}:`,
        ...input.pendingItemLabels.map((label) => `- ${label}`),
        '',
        `Continue setup: ${absoluteAppUrl(ctaPath)}`,
        '',
        `Unsubscribe from setup reminder emails: ${input.unsubscribeHref}`,
        '',
        '© 2027 Tevu',
    ];
    return lines.join('\n');
}

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
}