/** FEAT-057: the rendered waitlist page and form, and the ways in from the home page. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import WaitlistForm from '../components/WaitlistForm.astro';
import { catalog, waitlistServices } from '../content/features';
import Index from '../pages/index.astro';
import Waitlist from '../pages/waitlist.astro';
import { FIELD_ORDER, checkForm } from '../waitlist/waitlist';

const site = 'https://bulksaving.example';
let container: AstroContainer;
let page = '';
beforeAll(async () => {
  container = await AstroContainer.create({ astroConfig: { site } });
  page = await container.renderToString(Waitlist, { request: new Request(`${site}/waitlist`) });
});
const form = (apiUrl: string | undefined) => container.renderToString(WaitlistForm, { props: { apiUrl } });

describe('/waitlist', () => {
  it('has its own title, description and address', () => {
    expect(page).toContain('<title>Join the waitlist · Bulk Saving</title>');
    expect(page).toMatch(/<meta name="description" content="[^"]{40,}"/);
    expect(page).toContain(`href="${site}/waitlist"`);
  });

  it('every link to a section goes to the home page: those sections are not here', () => {
    expect(page).not.toMatch(/href="#/);
    expect(page).toContain('href="/#how"');
    expect(page).not.toContain('nav__links');
  });

  it('every field has a label and a place for its error, which it points to', () => {
    for (const name of FIELD_ORDER) {
      const input = page.match(new RegExp(`<input[^>]*id="waitlist-${name}"[^>]*>`))?.[0] ?? '';
      expect(input, name).toContain(`name="${name}"`);
      expect(input, name).toMatch(new RegExp(`aria-describedby="[^"]*waitlist-${name}-error"`));
      expect(page, name).toContain(`id="waitlist-${name}-error"`);
      if (name !== 'consent') expect(page, name).toContain(`for="waitlist-${name}"`);
    }
  });

  it('no box is ticked for you, consent least of all', () => {
    expect(page).not.toMatch(/<input[^>]*\schecked/);
  });

  it('offers catalog services, each once, plus "Something else"', () => {
    const slugs = [...page.matchAll(/name="services" value="([^"]+)"/g)].map((m) => m[1]);
    expect(slugs).toEqual([...waitlistServices, 'other']);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of waitlistServices) expect(catalog.some((c) => c.slug === slug), slug).toBe(true);
  });
});

describe('where the form sends', () => {
  it('to the API it was built with, whatever slash it ends in', async () => {
    expect(await form('https://api.example.com')).toContain('action="https://api.example.com/waitlist"');
    expect(await form('https://api.example.com/')).toContain('action="https://api.example.com/waitlist"');
  });

  it('built without one: no form at all, and the page says sign-ups are not open yet', async () => {
    const html = await form(undefined);
    expect(html).not.toContain('<form');
    expect(html).toContain('Sign-ups open soon.');
  });
});

describe('the way in, and what goes out', () => {
  it('from the header, the hero and the last panel of the home page', async () => {
    const home = await container.renderToString(Index, { request: new Request(`${site}/`) });
    expect((home.match(/href="\/waitlist"/g) ?? []).length).toBe(3);
  });

  it('the home page still loads its scenes and motion, and the waitlist page does not', async () => {
    const home = await container.renderToString(Index, { request: new Request(`${site}/`) });
    expect(home).toContain('HomeScripts.astro');
    expect(page).not.toContain('HomeScripts.astro');
  });

  it('the form sends exactly the fields the API reads', () => {
    const shared = readFileSync(fileURLToPath(new URL('../../../../packages/shared/src/index.ts', import.meta.url)), 'utf8');
    const block = /export interface JoinWaitlistBody \{([\s\S]*?)\n\}/.exec(shared)?.[1] ?? '';
    const fields = [...block.matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]).sort();
    const sent = checkForm({ society: 'Green Park', city: 'Pune', name: 'Asha', phone: '9876543210', services: [], committee: false, consent: true }, 'poster');
    expect('body' in sent ? Object.keys(sent.body).sort() : null).toEqual(fields);
  });
});
