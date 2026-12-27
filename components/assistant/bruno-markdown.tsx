import { createElement, Fragment, type ReactNode } from 'react';

function inlineNodes(text: string, keyPrefix: string): ReactNode[] {
    const nodes: ReactNode[] = [];
    const pattern = /\*\*([^*]+)\*\*/g;
    let cursor = 0;
    let match: RegExpExecArray | null;
    let index = 0;
    while ((match = pattern.exec(text))) {
        if (match.index > cursor) {
            nodes.push(text.slice(cursor, match.index));
        }
        nodes.push(createElement('strong', { key: `${keyPrefix}-b-${index}` }, match[1]));
        cursor = match.index + match[0].length;
        index += 1;
    }
    if (cursor < text.length) {
        nodes.push(text.slice(cursor));
    }
    return nodes;
}

/** Renders a small, safe subset: paragraphs, bold, bullets, and numbered steps. */
export function renderBrunoMarkdown(source: string): ReactNode {
    const lines = source.replace(/\r\n/g, '\n').split('\n');
    const blocks: ReactNode[] = [];
    let index = 0;

    while (index < lines.length) {
        const line = lines[index] ?? '';
        if (!line.trim()) {
            index += 1;
            continue;
        }

        if (/^\s*[-*]\s+/.test(line)) {
            const items: string[] = [];
            while (index < lines.length && /^\s*[-*]\s+/.test(lines[index] ?? '')) {
                items.push((lines[index] ?? '').replace(/^\s*[-*]\s+/, ''));
                index += 1;
            }
            blocks.push(
                createElement(
                    'ul',
                    { key: `ul-${index}`, className: 'mt-2 list-disc space-y-1 ps-5' },
                    items.map((item, itemIndex) => createElement('li', { key: itemIndex }, inlineNodes(item, `ul-${index}-${itemIndex}`))),
                ),
            );
            continue;
        }

        if (/^\s*\d+\.\s+/.test(line)) {
            const items: string[] = [];
            while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index] ?? '')) {
                items.push((lines[index] ?? '').replace(/^\s*\d+\.\s+/, ''));
                index += 1;
            }
            blocks.push(
                createElement(
                    'ol',
                    { key: `ol-${index}`, className: 'mt-2 list-decimal space-y-1 ps-5' },
                    items.map((item, itemIndex) => createElement('li', { key: itemIndex }, inlineNodes(item, `ol-${index}-${itemIndex}`))),
                ),
            );
            continue;
        }

        const paragraph: string[] = [];
        while (index < lines.length && (lines[index] ?? '').trim() && !/^\s*([-*]|\d+\.)\s+/.test(lines[index] ?? '')) {
            paragraph.push((lines[index] ?? '').trim());
            index += 1;
        }
        blocks.push(createElement('p', { key: `p-${index}`, className: blocks.length ? 'mt-2' : undefined }, inlineNodes(paragraph.join(' '), `p-${index}`)));
    }

    if (blocks.length === 0) {
        return null;
    }
    return createElement(Fragment, null, ...blocks);
}
