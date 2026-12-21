import { TEVU_HELP_KNOWLEDGE_BASE } from '@/lib/assistant/tevu-help-kb';

export type SeedArticle = {
    title: string;
    category: string;
    status: 'published' | 'draft';
    content: string;
};

const TITLE_MAP: Record<string, { title: string; category: string }> = {
    'Finding your way': { title: 'Finding Your Way', category: 'Settings' },
    'Dashboard (Fleet Overview)': { title: 'Dashboard (Fleet Overview)', category: 'Dashboard' },
    'Loads table': { title: 'Creating & Managing Loads', category: 'Loads' },
    'Create a load': { title: 'Create a Load', category: 'Loads' },
    'Load detail and status': { title: 'Load Detail and Status', category: 'Loads' },
    Billing: { title: 'Load Billing & Driver Privacy', category: 'Billing' },
    'Reports and history': { title: 'Reports and History', category: 'Loads' },
    Settlements: { title: 'Settlements', category: 'Settlements' },
    Contacts: { title: 'Contacts', category: 'Settings' },
    'Mailbox and Chat': { title: 'Mailbox and Chat', category: 'Settings' },
    'Fuel and IFTA': { title: 'Fuel Receipts & IFTA', category: 'Fuel' },
    Maintenance: { title: 'Maintenance', category: 'Maintenance' },
    'Settings, company, sidebar, and team': { title: 'Sidebar Auto-Close & Settings', category: 'Settings' },
    'What not to promise': { title: 'What Bruno Cannot Do', category: 'Settings' },
};

/** Split the static help guide into Knowledge Base rows for Bruno. */
export function seedKnowledgeArticles(source = TEVU_HELP_KNOWLEDGE_BASE): SeedArticle[] {
    const sections = source.split(/\n## /).slice(1);
    const articles: SeedArticle[] = [];
    for (const section of sections) {
        const newline = section.indexOf('\n');
        const heading = (newline === -1 ? section : section.slice(0, newline)).trim();
        const body = (newline === -1 ? '' : section.slice(newline + 1)).trim();
        const mapped = TITLE_MAP[heading];
        if (!mapped || !body) {
            continue;
        }
        articles.push({
            title: mapped.title,
            category: mapped.category,
            status: 'published',
            content: `${mapped.title}\n\n${body}`,
        });
    }
    return articles;
}

export function sqlString(value: string): string {
    return `'${value.replace(/'/g, "''")}'`;
}

export function seedArticlesInsertSql(articles = seedKnowledgeArticles()): string {
    const rows = articles.map(
        (article) => `  (${sqlString(article.title)}, ${sqlString(article.category)}, ${sqlString(article.content)}, ${sqlString(article.status)})`,
    );
    return `INSERT INTO public.bruno_knowledge_articles (title, category, content, status)
VALUES
${rows.join(',\n')}
ON CONFLICT (title) DO NOTHING;`;
}
