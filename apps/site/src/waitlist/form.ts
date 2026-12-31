/**
 * FEAT-057: the waitlist form on the page. The rules are in waitlist.ts. Nothing typed is lost
 * when sending fails: the fields stay as they are.
 */
import { FIELD_ORDER, checkForm, failureText, prefillFrom, shareOnWhatsApp, sourceFrom, type FieldName, type FormErrors, type JoinBody } from './waitlist';

/** Give up waiting for the server after this long, so a dead connection does not spin for ever. */
const TIMEOUT_MS = 20_000;

/** The HTTP status, or null when no answer came back. */
async function send(url: string, body: JoinBody): Promise<number | null> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      // Missing before Safari 16 and Chrome 103: those wait as long as the browser does.
      signal: AbortSignal.timeout?.(TIMEOUT_MS),
    });
    return res.status;
  } catch {
    return null;
  }
}

export function mountWaitlist(root: HTMLElement): void {
  const form = root.querySelector<HTMLFormElement>('[data-waitlist-form]');
  const done = root.querySelector<HTMLElement>('[data-waitlist-done]');
  const failed = root.querySelector<HTMLElement>('[data-waitlist-failed]');
  const button = root.querySelector<HTMLButtonElement>('[data-waitlist-submit]');
  if (!form || !done || !failed || !button) return;

  const params = new URLSearchParams(location.search);
  const from = sourceFrom(params);
  const field = (name: FieldName) => form.elements.namedItem(name) as HTMLInputElement;
  const prefill = prefillFrom(params);
  if (prefill.society && !field('society').value) field('society').value = prefill.society;
  if (prefill.city && !field('city').value) field('city').value = prefill.city;

  const showErrors = (errors: FormErrors) => {
    for (const name of FIELD_ORDER) {
      const out = form.querySelector<HTMLElement>(`#waitlist-${name}-error`);
      const message = errors[name];
      if (message) field(name).setAttribute('aria-invalid', 'true');
      else field(name).removeAttribute('aria-invalid');
      if (out) {
        out.textContent = message ?? '';
        out.hidden = !message;
      }
    }
  };
  // A corrected field stops complaining as soon as it is touched.
  for (const name of FIELD_ORDER) {
    field(name).addEventListener('input', () => {
      field(name).removeAttribute('aria-invalid');
      const out = form.querySelector<HTMLElement>(`#waitlist-${name}-error`);
      if (!out) return;
      out.hidden = true;
      out.textContent = ''; // hidden text is still read out through aria-describedby
    });
  }

  // It ships disabled: without this script the browser would post the form and show raw JSON.
  button.disabled = false;
  let sending = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    failed.hidden = true;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '');
    const result = checkForm(
      {
        society: text('society'),
        city: text('city'),
        name: text('name'),
        phone: text('phone'),
        services: data.getAll('services').map(String),
        committee: data.has('committee'),
        consent: data.has('consent'),
      },
      from,
    );
    if ('errors' in result) {
      showErrors(result.errors);
      const first = FIELD_ORDER.find((name) => result.errors[name]);
      if (first) field(first).focus();
      return;
    }
    showErrors({});

    sending = true;
    // Not `disabled`: that would drop the focus of someone who pressed Enter on it.
    button.setAttribute('aria-disabled', 'true');
    const label = button.textContent;
    button.textContent = 'Adding you…';
    const status = await send(form.action, result.body);
    sending = false;
    button.removeAttribute('aria-disabled');
    button.textContent = label;

    if (status !== 200) {
      failed.textContent = failureText(status);
      failed.hidden = false;
      return;
    }
    const { society, city } = result.body;
    const named = done.querySelector<HTMLElement>('[data-waitlist-society]');
    if (named) named.textContent = society;
    const share = done.querySelector<HTMLAnchorElement>('[data-waitlist-share]');
    if (share) share.href = shareOnWhatsApp(location.origin + location.pathname, society, city);
    form.hidden = true;
    done.hidden = false;
    done.querySelector<HTMLElement>('h2')?.focus();
  });
}
