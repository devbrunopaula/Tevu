import { sanitizeMailHtml } from '@/lib/mailbox/content';

export type OpenedMailAddressFields = {
    type: string;
    email?: string | null;
};

/** Whether the opened message should use trash-folder actions. */
export function isOpenedMailInTrash(selectedTab: string, mailType: string | null | undefined): boolean {
    return selectedTab === 'trash' || mailType === 'trash';
}

/** From / To lines for the opened-message header chevron (never placeholder demo emails). */
export function openedMailHeaderAddresses(viewerEmail: string, mail: OpenedMailAddressFields): { from: string; to: string } {
    const viewer = (viewerEmail ?? '').trim();
    const counterparty = (mail.email ?? '').trim();
    if (mail.type === 'sent_mail') {
        return { from: viewer || counterparty, to: counterparty };
    }
    return { from: counterparty, to: viewer };
}

export type MailboxPrintAttachment = { name: string };
export type MailboxPrintMail = {
    title: string;
    description: string;
    attachments?: MailboxPrintAttachment[] | null;
};

export type MailboxPrintMeta = {
    from: string;
    to: string;
    dateLabel: string;
};

function escapeHtmlText(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function buildMailboxPrintDocument(mail: MailboxPrintMail, meta: MailboxPrintMeta, bodyHtml: string): string {
    const attachmentBlock =
        mail.attachments && mail.attachments.length > 0
            ? `<section class="attachments"><h2>Attachments</h2><ul>${mail.attachments
                  .map((file) => `<li>${escapeHtmlText(file.name)}</li>`)
                  .join('')}</ul></section>`
            : '';
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtmlText(mail.title)}</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 1.5rem; color: #111; }
  h1 { font-size: 1.25rem; margin: 0 0 1rem; }
  .meta { margin: 0 0 1.25rem; font-size: 0.875rem; line-height: 1.5; }
  .meta dt { font-weight: 600; display: inline; }
  .meta dd { display: inline; margin: 0 1rem 0 0; }
  .body { font-size: 0.9375rem; line-height: 1.55; }
  .body img { max-width: 100%; height: auto; }
  .attachments { margin-top: 1.5rem; font-size: 0.875rem; }
  .attachments h2 { font-size: 1rem; margin: 0 0 0.5rem; }
  @media print { body { margin: 0.75in; } }
</style>
</head>
<body>
<h1>${escapeHtmlText(mail.title)}</h1>
<dl class="meta">
  <dt>From:</dt><dd>${escapeHtmlText(meta.from)}</dd>
  <dt>To:</dt><dd>${escapeHtmlText(meta.to)}</dd>
  <dt>Date:</dt><dd>${escapeHtmlText(meta.dateLabel)}</dd>
</dl>
<div class="body">${bodyHtml}</div>
${attachmentBlock}
</body>
</html>`;
}

export type PrintHtmlFn = (html: string) => void;

/** Hidden iframe print helper; falls back to {@link window.print} when iframe print is unavailable. */
export function printHtmlInHiddenFrame(html: string, root: Pick<Document, 'body'> & { defaultView: Window | null }): void {
    const doc = root as Document;
    const frame = doc.createElement('iframe');
    frame.setAttribute('title', 'Print email');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';
    doc.body.appendChild(frame);
    const win = frame.contentWindow;
    const cleanup = () => {
        frame.remove();
    };
    const runPrint = () => {
        try {
            win?.focus();
            win?.print();
        } catch {
            doc.defaultView?.print();
        } finally {
            setTimeout(cleanup, 1000);
        }
    };
    const frameDoc = win?.document;
    if (!frameDoc) {
        cleanup();
        doc.defaultView?.print();
        return;
    }
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();
    if (win?.document.readyState === 'complete') {
        runPrint();
    } else {
        win?.addEventListener('load', runPrint, { once: true });
    }
}

export function printOpenedMailboxMail(
    mail: MailboxPrintMail,
    meta: MailboxPrintMeta,
    options?: { sanitizeHtml?: (html: string) => string; printHtml?: PrintHtmlFn },
): void {
    const sanitize = options?.sanitizeHtml ?? sanitizeMailHtml;
    const bodyHtml = sanitize(mail.description ?? '');
    const html = buildMailboxPrintDocument(mail, meta, bodyHtml);
    if (options?.printHtml) {
        options.printHtml(html);
        return;
    }
    if (typeof document === 'undefined') {
        return;
    }
    printHtmlInHiddenFrame(html, document);
}