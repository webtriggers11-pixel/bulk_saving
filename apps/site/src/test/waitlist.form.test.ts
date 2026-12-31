/**
 * FEAT-057: the form in a DOM: errors, focus, sending, failing and the confirmation, on the real
 * rendered markup. jsdom belongs to the web app; it is borrowed from there, so that the site
 * does not get a dependency of its own for one test.
 */
import { createRequire } from 'node:module';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import WaitlistForm from '../components/WaitlistForm.astro';
import { mountWaitlist } from '../waitlist/form';

interface Dom {
  window: Window & typeof globalThis;
}
const { JSDOM } = createRequire(new URL('../../../web/package.json', import.meta.url))('jsdom') as {
  JSDOM: new (html: string, options: { url: string }) => Dom;
};

let html = '';
beforeAll(async () => {
  const container = await AstroContainer.create();
  html = await container.renderToString(WaitlistForm, { props: { apiUrl: 'https://api.example.com' } });
});

let doc: Document;
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const input = (id: string) => doc.getElementById(`waitlist-${id}`) as HTMLInputElement;
const button = () => doc.querySelector<HTMLButtonElement>('[data-waitlist-submit]')!;
const failed = () => doc.querySelector<HTMLElement>('[data-waitlist-failed]')!;
const type = (id: string, value: string) => {
  input(id).value = value;
  input(id).dispatchEvent(new (doc.defaultView as unknown as typeof globalThis).Event('input', { bubbles: true }));
};
function open(search = '') {
  const dom = new JSDOM(`<main>${html}</main>`, { url: `https://bulk.example/waitlist${search}` });
  doc = dom.window.document;
  vi.stubGlobal('location', dom.window.location);
  vi.stubGlobal('FormData', dom.window.FormData);
  mountWaitlist(doc.querySelector<HTMLElement>('[data-waitlist]')!);
}
function fillIn() {
  type('society', 'Green Park');
  type('city', 'Pune');
  type('name', 'Asha');
  type('phone', '98765 43210');
  input('consent').checked = true;
}

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('the waitlist form in a page', () => {
  it('cannot be sent before the script that sends it is there', () => {
    expect(html).toMatch(/<button[^>]*\sdisabled/);
    open();
    expect(button().disabled).toBe(false);
  });

  it('names every mistake, moves to the first, and stops complaining about a field once it is touched', () => {
    open();
    type('city', 'Pune');
    button().click();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(doc.activeElement).toBe(input('society'));
    expect(input('society').getAttribute('aria-invalid')).toBe('true');
    expect(input('city').hasAttribute('aria-invalid')).toBe(false);
    const error = doc.getElementById('waitlist-society-error')!;
    expect([error.hidden, error.textContent]).toEqual([false, "Enter your society's name."]);
    type('society', 'G');
    expect(input('society').hasAttribute('aria-invalid')).toBe(false);
    expect([error.hidden, error.textContent]).toEqual([true, '']);
  });

  it('sends once however often it is tapped, then confirms and offers the link for neighbours', async () => {
    open('?from=instagram');
    fillIn();
    button().click();
    button().click();
    button().click();
    await vi.waitFor(() => expect(doc.querySelector<HTMLElement>('[data-waitlist-done]')!.hidden).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.example.com/waitlist');
    expect(JSON.parse(String(init.body))).toMatchObject({ society: 'Green Park', phone: '+919876543210', consent: true, from: 'instagram' });
    expect(doc.querySelector<HTMLElement>('[data-waitlist-form]')!.hidden).toBe(true);
    expect(doc.activeElement?.textContent).toBe("You're on the list.");
    const share = new URL(doc.querySelector<HTMLAnchorElement>('[data-waitlist-share]')!.href);
    expect(share.searchParams.get('text')).toContain('https://bulk.example/waitlist?society=Green+Park&city=Pune&from=neighbour');
  });

  it.each([
    ['no answer', () => Promise.reject(new TypeError('Failed to fetch')), /couldn't reach/],
    ['too many', () => Promise.resolve(new Response('{}', { status: 429 })), /Too many people/],
    ['our fault', () => Promise.resolve(new Response('{}', { status: 500 })), /problem on our side/],
  ])('%s: says so, keeps what was typed, and can be sent again', async (_, answer, message) => {
    open();
    fillIn();
    fetchMock.mockImplementationOnce(answer);
    button().click();
    await vi.waitFor(() => expect(failed().hidden).toBe(false));
    expect(failed().textContent).toMatch(message);
    expect(input('phone').value).toBe('98765 43210');
    expect(button().textContent).toBe('Join the waitlist');
    button().click();
    await vi.waitFor(() => expect(doc.querySelector<HTMLElement>('[data-waitlist-done]')!.hidden).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('works in a browser without AbortSignal.timeout', async () => {
    vi.stubGlobal('AbortSignal', {});
    open();
    fillIn();
    button().click();
    await vi.waitFor(() => expect(doc.querySelector<HTMLElement>('[data-waitlist-done]')!.hidden).toBe(false));
  });

  it("fills in a neighbour's society as text, never as markup", () => {
    open(`?society=${encodeURIComponent('<img src=x onerror=alert(1)>')}&city=Pune`);
    expect(input('society').value).toBe('<img src=x onerror=alert(1)>');
    expect(doc.querySelector('img')).toBeNull();
  });
});
