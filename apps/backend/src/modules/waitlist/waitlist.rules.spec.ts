import { serviceNameFromSlug, societyKeyOf } from './waitlist.rules';

describe('societyKeyOf (FEAT-057, ADR-0067)', () => {
  const same = (a: [string, string], b: [string, string]) => expect(societyKeyOf(...a)).toBe(societyKeyOf(...b));
  const different = (a: [string, string], b: [string, string]) => expect(societyKeyOf(...a)).not.toBe(societyKeyOf(...b));

  it('folds case, spacing, punctuation and the words every society has', () => {
    same(['Green Park Society', 'Pune'], ['  green   park ', 'PUNE']);
    same(['Greenpark', 'Pune'], ['Green Park Co-operative Housing Society Ltd.', 'Pune']);
    same(['Green Park C.H.S.', 'Pune'], ['The Green Park Apartments', 'Pune']);
    same(["St. Mary's Towers", 'Pune'], ['St Marys Towers', 'Pune']);
    same(['Rose & Lily CHS', 'Navi Mumbai'], ['rose and lily c.h.s', 'navi mumbai']);
  });

  it('knows old and new city names, and ignores a state after a comma', () => {
    same(['Green Park', 'Bangalore'], ['Green Park', 'Bengaluru, Karnataka']);
    same(['Green Park', 'New Delhi'], ['Green Park', 'Delhi']);
    same(['Green Park', 'Gurgaon'], ['Green Park', 'Gurugram']);
  });

  it('keeps different societies and different cities apart', () => {
    different(['Green Park', 'Pune'], ['Green Park', 'Mumbai']);
    different(['Green Park Phase 1', 'Pune'], ['Green Park Phase 2', 'Pune']);
    different(['Green Park', 'Mumbai'], ['Green Park', 'Navi Mumbai']);
  });

  it('keeps a name made only of those words, and names in other scripts', () => {
    expect(societyKeyOf('The Housing Society', 'Pune')).toBe('thehousingsociety|pune');
    expect(societyKeyOf('हरित पार्क', 'पुणे')).toBe('हरितपार्क|पुणे');
    different(['हरित पार्क', 'पुणे'], ['नील पार्क', 'पुणे']);
  });
});

describe('serviceNameFromSlug', () => {
  it('reads as words when the catalog has no such service', () => {
    expect(serviceNameFromSlug('sofa-shampoo')).toBe('Sofa shampoo');
    expect(serviceNameFromSlug('other')).toBe('Something else');
  });
});
