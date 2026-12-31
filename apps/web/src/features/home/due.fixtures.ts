import type { DueServiceDto } from '@bulk/shared';

/** AC servicing, last done on 12 January 2026, due since July (FEAT-054). */
export function dueService(over: Partial<DueServiceDto> = {}): DueServiceDto {
  return {
    service: {
      id: 'svc_ac',
      name: 'AC Servicing',
      slug: 'ac',
      category: 'Appliances',
      unitLabel: 'AC unit',
      unitLabelPlural: 'AC units',
      unitDescription: null,
    },
    repeatMonths: 6,
    lastDoneAt: '2026-01-12T06:00:00.000Z',
    dueOn: '2026-07-12',
    askedByMe: false,
    openRoundId: null,
    ...over,
  };
}
