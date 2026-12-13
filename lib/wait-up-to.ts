/** Give the caller its fallback at the deadline and let the read finish.
 * Clear the timer as soon as the result or an error arrives. */
export async function waitUpTo<T, F>(ms: number, read: () => Promise<T>, fallback: F): Promise<T | F> {
  let timer!: ReturnType<typeof setTimeout>;
  try {
    return await new Promise<T | F>((resolve, reject) => {
      timer = setTimeout(resolve, ms, fallback);
      read().then(resolve, reject);
    });
  } finally {
    clearTimeout(timer);
  }
}
