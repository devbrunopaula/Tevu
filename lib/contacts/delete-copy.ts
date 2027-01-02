export function deleteContactBody(contactName: string): string {
    return `This permanently deletes ${contactName} and can't be undone.`;
}

export function deleteContactLinkedLoadsLine(linkedLoadCount: number): string | null {
    if (linkedLoadCount <= 0) {
        return null;
    }
    const noun = linkedLoadCount === 1 ? 'load' : 'loads';
    return `Linked to ${linkedLoadCount} ${noun} — those loads keep the name and address that were saved on them.`;
}