/** Lightweight HTML <-> markdown for the Help Article editor. */

export function markdownToHtml(markdown: string): string {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const html: string[] = [];
    let list: 'ul' | 'ol' | null = null;

    const closeList = () => {
        if (list) {
            html.push(`</${list}>`);
            list = null;
        }
    };

    const inline = (text: string) =>
        escapeHtml(text)
            .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');

    for (const line of lines) {
        const heading = line.match(/^##\s+(.+)/);
        if (heading) {
            closeList();
            html.push(`<h2>${inline(heading[1] ?? '')}</h2>`);
            continue;
        }
        const ordered = line.match(/^\d+\.\s+(.+)/);
        if (ordered) {
            if (list !== 'ol') {
                closeList();
                html.push('<ol>');
                list = 'ol';
            }
            html.push(`<li>${inline(ordered[1] ?? '')}</li>`);
            continue;
        }
        const bullet = line.match(/^[-*]\s+(.+)/);
        if (bullet) {
            if (list !== 'ul') {
                closeList();
                html.push('<ul>');
                list = 'ul';
            }
            html.push(`<li>${inline(bullet[1] ?? '')}</li>`);
            continue;
        }
        closeList();
        if (!line.trim()) {
            continue;
        }
        html.push(`<p>${inline(line)}</p>`);
    }
    closeList();
    return html.join('');
}

export function htmlToMarkdown(html: string): string {
    const withBreaks = html
        .replace(/<div><br\s*\/?><\/div>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<ol[\s\S]*?<\/ol>/gi, (block) => {
            let index = 0;
            return block.replace(/<li[^>]*>/gi, () => `${++index}. `).replace(/<\/?(ol|li)[^>]*>/gi, '\n');
        })
        .replace(/<\/(p|h2|li|div)>/gi, '\n')
        .replace(/<h2[^>]*>/gi, '## ')
        .replace(/<li[^>]*>/gi, '- ')
        .replace(/<\/?(ul|ol)[^>]*>/gi, '\n')
        .replace(/<strong[^>]*>/gi, '**')
        .replace(/<\/strong>/gi, '**')
        .replace(/<b[^>]*>/gi, '**')
        .replace(/<\/b>/gi, '**')
        .replace(/<em[^>]*>/gi, '*')
        .replace(/<\/em>/gi, '*')
        .replace(/<i[^>]*>/gi, '*')
        .replace(/<\/i>/gi, '*')
        .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '[$2]($1)');
    return stripTags(withBreaks)
        .replace(/\u00a0/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function escapeHtml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function stripTags(value: string): string {
    return value
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
}
