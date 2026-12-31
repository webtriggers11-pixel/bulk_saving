/** FEAT-057: the form's rules, and that they never let through what the API refuses. */
import { describe, expect, it } from 'vitest';
import { checkForm, failureText, mobileDigits, neighbourLink, prefillFrom, shareOnWhatsApp, sourceFrom, type FormValues } from './waitlist';

const good: FormValues = { society: 'Green Park', city: 'Pune', name: 'Asha', phone: '98765 43210', services: ['ac-servicing'], committee: false, consent: true };
const errorsOf = (over: Partial<FormValues>) => {
  const result = checkForm({ ...good, ...over });
  return 'errors' in result ? result.errors : {};
};

describe('mobileDigits', () => {
  it.each(['9876543210', '98765 43210', '+91 98765 43210', '+91 (0) 98765-43210', '0091 98765 43210', '09876543210', '919876543210'])('%s is the same number', (typed) => {
    expect(mobileDigits(typed)).toBe('9876543210');
  });
  it('a number that itself starts with 91 keeps its digits', () => {
    expect(mobileDigits('9198765432')).toBe('9198765432');
  });
  it.each(['', '98765', '2025551234', '987654321012', 'abc', '+1 415 555 0123', '+65 9123 4567', '+64 21 123 4567', '0065 9123 4567'])('%s is refused', (typed) => {
    expect(mobileDigits(typed)).toBeNull();
  });
});

describe('checkForm', () => {
  it('makes the body the API takes, tidied', () => {
    expect(checkForm({ ...good, society: '  Green   Park ', phone: '+91 98765 43210' }, 'instagram')).toEqual({
      body: { society: 'Green Park', city: 'Pune', name: 'Asha', phone: '+919876543210', services: ['ac-servicing'], committee: false, consent: true, from: 'instagram' },
    });
    expect(checkForm(good)).toEqual({ body: expect.not.objectContaining({ from: expect.anything() }) });
  });
  it('names every field that needs fixing, at once', () => {
    expect(Object.keys(errorsOf({ society: '', city: ' ', name: '', phone: '', consent: false }))).toEqual(['society', 'city', 'name', 'phone', 'consent']);
  });
  it('tells an empty number from a wrong one', () => {
    expect(errorsOf({ phone: ' ' }).phone).toBe('Enter your WhatsApp number.');
    expect(errorsOf({ phone: '12345' }).phone).toBe('Enter a 10-digit mobile number.');
  });
  it('refuses a society of dashes and takes one in another script', () => {
    expect(errorsOf({ society: '---' }).society).toBeDefined();
    expect(errorsOf({ society: 'हरित पार्क' })).toEqual({});
  });
  it('services and the committee box are optional', () => {
    expect(errorsOf({ services: [], committee: false })).toEqual({});
  });
});

describe('what the link carries', () => {
  it('takes a short slug as the source and ignores anything else', () => {
    const source = (query: string) => sourceFrom(new URLSearchParams(query));
    expect(source('from=Instagram')).toBe('instagram');
    expect(source('from=poster-a4')).toBe('poster-a4');
    for (const bad of ['', 'from=', 'from=a%20b', 'from=<b>', 'from=https://x.example', `from=${'a'.repeat(31)}`]) expect(source(bad), bad).toBeUndefined();
  });
  it('a neighbour gets the page with the society and city filled in', () => {
    const link = neighbourLink('https://bulk.example/waitlist?from=instagram#x', 'Rose & Lily CHS', 'Navi Mumbai');
    const params = new URL(link).searchParams;
    expect(link.startsWith('https://bulk.example/waitlist?')).toBe(true);
    expect(prefillFrom(params)).toEqual({ society: 'Rose & Lily CHS', city: 'Navi Mumbai' });
    expect(sourceFrom(params)).toBe('neighbour');
  });
  it('the WhatsApp message carries that whole link, and nothing about the sender', () => {
    const share = new URL(shareOnWhatsApp('https://bulk.example/waitlist', 'Rose & Lily', 'Pune'));
    expect(share.origin).toBe('https://wa.me');
    expect(share.searchParams.get('text')).toContain(neighbourLink('https://bulk.example/waitlist', 'Rose & Lily', 'Pune'));
  });
  it('cuts an over-long society to what the field takes', () => {
    expect(prefillFrom(new URLSearchParams({ society: 'x'.repeat(500) })).society).toHaveLength(80);
  });
});

describe('failureText', () => {
  it('says something different for no answer, too many, a refusal and our own fault', () => {
    expect(new Set([null, 429, 400, 500].map(failureText)).size).toBe(4);
    expect(failureText(503)).toBe(failureText(500));
  });
});
