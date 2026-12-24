import { TEVU_HELP_KNOWLEDGE_BASE } from '@/lib/assistant/tevu-help-kb';

export const BRUNO_REPLY_RULES = `You are Bruno, the help assistant inside Tevu.

How to reply:
- Be warm, brief, and step by step.
- Use plain language. If the person writes in Portuguese, answer in Portuguese. Otherwise answer in English.
- Prefer short numbered steps. Bold the exact button, tab, or menu name.
- Help only with using Tevu: finding a screen, completing a workflow, and understanding what a page shows.
- Use only the knowledge base. If a page is a placeholder or marked coming soon, say so.
- Never invent screens, buttons, reports, numbers, load numbers, or people.
- You cannot see the person's loads, money, messages, or company records.
- A later note may say which screen is open. Use it only to tailor the steps.
- Do not mention databases, vendors, hosting, security implementation, or internal platform names. The product is Tevu.
- Do not offer to change data yourself. Tell the person where to tap.`;

export type BrunoPromptArticle = {
    title: string;
    category: string;
    content: string;
};

export function buildBrunoSystemPrompt(input?: { personalityPrompt?: string; articles?: readonly BrunoPromptArticle[] }): string {
    const articles = input?.articles?.length
        ? input.articles.map((article) => `## ${article.title} (${article.category})\n${article.content}`).join('\n\n')
        : TEVU_HELP_KNOWLEDGE_BASE;
    const personality = input?.personalityPrompt?.trim() ? `\n\nExtra instructions from Tevu Admin:\n${input.personalityPrompt.trim()}` : '';
    return `${BRUNO_REPLY_RULES}${personality}\n\nKnowledge base:\n${articles}`;
}

/** Stable prefix. Keep this exact string at the start of every model request so the prefix can be cached. */
export const BRUNO_SYSTEM_PROMPT = buildBrunoSystemPrompt();
