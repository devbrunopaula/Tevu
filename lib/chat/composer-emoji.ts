export type ComposerEmojiCategory = {
    id: string;
    label: string;
    emojis: readonly string[];
};

export const COMPOSER_EMOJI_CATEGORIES: readonly ComposerEmojiCategory[] = [
    {
        id: 'smileys',
        label: 'Smileys',
        emojis: ['😀', '😊', '🙂', '😂', '😅', '😉', '😎', '🥳', '🙏', '🤝', '👍', '👎', '✅', '❌', '❤️', '💪'],
    },
    {
        id: 'trucking',
        label: 'Trucking',
        emojis: ['🚛', '🚚', '📦', '🏗️', '⛽', '🔧', '🛞', '📍', '🗺️', '🛣️', '⚖️', '🧊', '🌧️', '☀️', '🦺', '🔑'],
    },
    {
        id: 'work',
        label: 'Work',
        emojis: ['📅', '🕐', '⏰', '🔥', '💯', '⚠️', '📞', '💬', '📋', '✍️', '🎯', '💵', '🧾', '🏁', '🆗', '👌'],
    },
] as const;

/** Insert emoji at the input caret, replacing any selected range. */
export function insertEmojiAtCursor(
    value: string,
    emoji: string,
    selectionStart: number,
    selectionEnd: number,
): { value: string; selectionStart: number; selectionEnd: number } {
    const start = Math.max(0, Math.min(selectionStart, value.length));
    const end = Math.max(start, Math.min(selectionEnd, value.length));
    const before = value.slice(0, start);
    const after = value.slice(end);
    const nextValue = before + emoji + after;
    const cursor = start + emoji.length;
    return { value: nextValue, selectionStart: cursor, selectionEnd: cursor };
}