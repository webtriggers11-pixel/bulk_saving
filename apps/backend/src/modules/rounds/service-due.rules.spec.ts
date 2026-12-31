import { type DueCandidate, dueKey, planDue } from './service-due.rules';

const due = (residentId: string, serviceId: string, dueOn = '2027-06-30'): DueCandidate => ({ residentId, serviceId, dueOn });

const plan = (rows: DueCandidate[], over: Partial<Omit<Parameters<typeof planDue>[0], 'due'>> = {}) =>
  planDue({ due: rows, toldBefore: new Set(), toldToday: new Map(), reminded: new Set(), ...over }).map(dueKey);

describe('planDue: which "due again" messages go out today (FEAT-054)', () => {
  const ac = due('asha', 'ac', '2027-06-28');
  const pest = due('asha', 'pest');

  it('the key names the person, the service and the due date', () => {
    expect(dueKey(ac)).toBe('SERVICE_DUE:asha:ac:2027-06-28');
  });

  it('one message per person, for what has been due longest; each person has their own', () => {
    expect(plan([ac, pest, due('ravi', 'pest')])).toEqual([dueKey(ac), 'SERVICE_DUE:ravi:pest:2027-06-30']);
  });

  it('the second service has its turn once the first was told on an earlier day', () => {
    expect(plan([ac, pest], { toldBefore: new Set([dueKey(ac)]) })).toEqual([dueKey(pest)]);
    expect(plan([ac, pest], { toldBefore: new Set([dueKey(ac), dueKey(pest)]) })).toEqual([]);
  });

  it('the same service falling due again is a new message', () => {
    expect(plan([ac], { toldBefore: new Set(['SERVICE_DUE:asha:ac:2026-12-28']) })).toEqual([dueKey(ac)]);
  });

  it('nobody who gets a group-buy reminder today; the others still do', () => {
    expect(plan([ac, due('ravi', 'ac')], { reminded: new Set(['asha']) })).toEqual(['SERVICE_DUE:ravi:ac:2027-06-30']);
  });

  it('a run repeated the same day gives the same message, never the next one', () => {
    expect(plan([ac, pest], { toldToday: new Map([['asha', dueKey(ac)]]) })).toEqual([dueKey(ac)]);
    // Told about pest this morning, and AC has come first since (its rate was changed): still one a day.
    expect(plan([ac, pest], { toldToday: new Map([['asha', dueKey(pest)]]) })).toEqual([dueKey(pest)]);
    expect(plan([ac], { toldToday: new Map([['asha', dueKey(pest)]]) })).toEqual([]);
  });
});
