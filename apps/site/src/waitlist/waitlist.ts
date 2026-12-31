/**
 * FEAT-057 (ADR-0067): the waitlist form's rules, with no DOM: reading and checking what was
 * typed, what the link carried, what to say when sending fails, and the link a neighbour gets.
 * form.ts wires them to the page.
 */

export type FieldName = 'society' | 'city' | 'name' | 'phone' | 'consent';

/** In the order the form shows them: the first wrong one gets the focus. */
export const FIELD_ORDER: readonly FieldName[] = ['society', 'city', 'name', 'phone', 'consent'];

export interface FormValues {
  society: string;
  city: string;
  name: string;
  phone: string;
  services: string[];
  committee: boolean;
  consent: boolean;
}

/** The body of `POST /waitlist` (`JoinWaitlistBody` in packages/shared; test/waitlist.page.test.ts compares them). */
export interface JoinBody extends FormValues {
  from?: string;
}

export type FormErrors = Partial<Record<FieldName, string>>;

/** The ten digits of an Indian mobile from any way of typing it, or null. The +91 is printed on the field. */
export function mobileDigits(typed: string): string | null {
  let digits = typed.replace(/\D/g, '');
  // "+65 9123 4567" has ten digits too, and is somebody in Singapore.
  if (/^[\s(]*(\+|00)/.test(typed)) {
    digits = digits.replace(/^00/, '');
    if (!digits.startsWith('91')) return null;
    digits = digits.slice(2);
  } else if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

const oneLine = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
const hasText = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);

/** The body to send, or what to fix. */
export function checkForm(values: FormValues, from?: string): { body: JoinBody } | { errors: FormErrors } {
  const society = oneLine(values.society);
  const city = oneLine(values.city);
  const name = oneLine(values.name);
  const digits = mobileDigits(values.phone);
  const errors: FormErrors = {};
  if (society.length < 2 || !hasText(society)) errors.society = "Enter your society's name.";
  if (city.length < 2 || !hasText(city)) errors.city = 'Enter your city.';
  if (!hasText(name)) errors.name = 'Enter your name.';
  if (!digits) errors.phone = values.phone.trim() ? 'Enter a 10-digit mobile number.' : 'Enter your WhatsApp number.';
  if (!values.consent) errors.consent = 'Tick this so we can message you.';
  if (Object.keys(errors).length > 0) return { errors };
  return {
    body: { society, city, name, phone: `+91${digits}`, services: values.services, committee: values.committee, consent: true, ...(from ? { from } : {}) },
  };
}

/** `?from=instagram`: which post or poster the link was on. Anything that is not a short slug is ignored. */
export function sourceFrom(params: URLSearchParams): string | undefined {
  const from = params.get('from')?.trim().toLowerCase() ?? '';
  return from.length <= 30 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(from) ? from : undefined;
}

/** What a neighbour's link fills in, cut to what the fields accept. */
export function prefillFrom(params: URLSearchParams): { society: string; city: string } {
  return { society: oneLine(params.get('society') ?? '').slice(0, 80), city: oneLine(params.get('city') ?? '').slice(0, 60) };
}

/** The page with this society filled in, for a neighbour. */
export function neighbourLink(pageUrl: string, society: string, city: string): string {
  const url = new URL(pageUrl);
  url.search = new URLSearchParams({ society, city, from: 'neighbour' }).toString();
  url.hash = '';
  return url.href;
}

/** Opens WhatsApp with the message ready; the person picks who gets it. */
export function shareOnWhatsApp(pageUrl: string, society: string, city: string): string {
  const text = `I put ${society} on the Bulk Saving waitlist. Neighbours book a home service together, and the price drops as more flats join. Add your name so they start with us: ${neighbourLink(pageUrl, society, city)}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** What to say when it was not saved. `status` is null when no answer came back at all. */
export function failureText(status: number | null): string {
  if (status === null) return "We couldn't reach our server. Check your connection and try again.";
  if (status === 429) return 'Too many people have signed up from this connection just now. Try again in an hour, or switch to mobile data.';
  if (status === 400) return "Something here doesn't look right. Check the details and try again.";
  return "That didn't save because of a problem on our side. Try again in a few minutes.";
}
