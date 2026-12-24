export type SettledPair<A, B> = [PromiseSettledResult<A>, PromiseSettledResult<B>];

/**
 * Invokes both lookups immediately and waits for each to settle.
 * One failure does not leave the other as an unhandled rejection.
 */
export function startPair<A, B>(left: () => Promise<A>, right: () => Promise<B>): Promise<SettledPair<A, B>> {
    return settleTwo(left(), right());
}

export async function settleTwo<A, B>(left: Promise<A>, right: Promise<B>): Promise<SettledPair<A, B>> {
    const settled = await Promise.allSettled([left, right]);
    return [settled[0] as PromiseSettledResult<A>, settled[1] as PromiseSettledResult<B>];
}
