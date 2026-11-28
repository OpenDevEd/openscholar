/** An email address as every form and server check takes it: something, an @, a domain with a dot, no spaces, and no longer than an address may be. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LONGEST = 254;

export const isEmail = (text: string) => text.length <= LONGEST && EMAIL.test(text);
