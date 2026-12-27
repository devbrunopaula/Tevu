import { clampPickerLeft, REACTION_PICKER_EDGE_MARGIN } from '@/lib/chat/reaction-picker-position';

export const COMPOSER_EMOJI_PICKER_WIDTH = 300;
export const COMPOSER_EMOJI_PICKER_HEIGHT = 288;
export const COMPOSER_EMOJI_PICKER_GAP = 8;

export function composerEmojiPickerTop(anchorTop: number, pickerHeight = COMPOSER_EMOJI_PICKER_HEIGHT, gap = COMPOSER_EMOJI_PICKER_GAP): number {
    return Math.max(REACTION_PICKER_EDGE_MARGIN, anchorTop - pickerHeight - gap);
}

export function composerEmojiPickerLeft(
    anchorLeft: number,
    pickerWidth: number,
    viewportWidth: number,
    minLeft: number,
): number {
    return clampPickerLeft(anchorLeft, pickerWidth, viewportWidth, minLeft);
}