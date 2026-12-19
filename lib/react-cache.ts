import * as React from 'react';

type ReactCache = <Args extends unknown[], Result>(fn: (...args: Args) => Result) => (...args: Args) => Result;

const reactCache = (React as { cache?: ReactCache }).cache;

/**
 * React's per-request cache when this file is bundled for the server.
 * The plain Node test runtime's React build has no cache export, so the
 * function is returned unchanged there.
 */
export const cache: ReactCache = typeof reactCache === 'function' ? reactCache : (fn) => fn;
