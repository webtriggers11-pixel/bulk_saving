import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { DueServiceDto } from '@bulk/shared';
import { Button } from '../../components/ui/button';
import { Card, CardEyebrow } from '../../components/ui/card';
import { ConfirmSheet } from '../../components/ui/confirm-sheet';
import { Icon } from '../../components/ui/icon';
import { ApiError } from '../../lib/api';
import { anyPaused, OFFLINE_QUEUED_TEXT, OFFLINE_WAITING_LABEL } from '../../lib/offline';
import { formatUnits } from '../../lib/units';
import { useDueServices, useMarkServiceDone, useServiceAsk } from '../catalog/useCatalog';

/** "12 Jan", with the year when it isn't this one. Indian dates, like the due date itself. */
export function formatDoneDate(iso: string, now: Date = new Date()): string {
  const year = (at: Date) => at.toLocaleDateString('en-GB', { year: 'numeric', timeZone: 'Asia/Kolkata' });
  const done = new Date(iso);
  return done.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(year(done) === year(now) ? {} : { year: 'numeric' }),
    timeZone: 'Asia/Kolkata',
  });
}

function DueRow({ due }: { due: DueServiceDto }) {
  const navigate = useNavigate();
  const ask = useServiceAsk();
  const done = useMarkServiceDone();
  const [confirming, setConfirming] = useState(false);
  const { service, repeatMonths, openRoundId, askedByMe } = due;

  return (
    <li className="flex flex-col gap-2 rounded-inset border border-line/15 bg-paper/40 p-3.5" data-testid={`due-${service.slug}`}>
      {/* Wraps rather than squeezes (BUG-015): on a narrow phone the button drops below. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-[1_1_9rem]">
          <h3 className="text-body font-extrabold text-ink">{service.name} is due</h3>
          <p className="mt-0.5 text-meta text-ink-muted">Last done {formatDoneDate(due.lastDoneAt)}</p>
        </div>
        {openRoundId ? (
          <Button size="sm" onClick={() => navigate(`/rounds?join=${encodeURIComponent(openRoundId)}`)}>
            Join the group buy
            <span className="sr-only">: {service.name}</span>
          </Button>
        ) : (
          !askedByMe && (
            <Button size="sm" disabled={ask.isPending} onClick={() => ask.mutate({ serviceId: service.id, asked: false })}>
              {ask.isPaused ? OFFLINE_WAITING_LABEL : ask.isPending ? 'Asking…' : 'Ask for it'}
              <span className="sr-only">: {service.name}</span>
            </Button>
          )
        )}
      </div>
      {openRoundId ? (
        <p className="text-micro text-ink-muted">It is open in your society now.</p>
      ) : askedByMe ? (
        <p className="flex items-start gap-1.5 text-micro font-bold text-ink-soft" role="status">
          <Icon name="check" size={14} strokeWidth={2.4} className="mt-px shrink-0 text-brand-ink" />
          You asked. When it opens, you’re in with {formatUnits(1, service)}, and we’ll tell you.
        </p>
      ) : (
        <p className="text-micro text-ink-muted">
          When it opens, you’re in with {formatUnits(1, service)}. You can change it or leave.
        </p>
      )}
      {anyPaused(ask, done) && (
        <p role="status" className="text-micro font-bold text-amber-ink">
          {OFFLINE_QUEUED_TEXT}
        </p>
      )}
      {ask.isError && (
        <p role="alert" className="text-micro font-bold text-danger-ink">
          {ask.error instanceof ApiError && ask.error.code === 'ROUND_ALREADY_OPEN'
            ? 'A group buy for this just opened, so you can join it now.'
            : 'Couldn’t send that. Please try again.'}
        </p>
      )}
      <button
        type="button"
        aria-label={`${service.name}: already done`}
        onClick={() => {
          done.reset();
          setConfirming(true);
        }}
        className="press t -my-1 min-h-touch self-start rounded-chip text-meta font-bold text-brand-ink underline focus-visible:shadow-focus focus-visible:outline-none"
      >
        Already done
      </button>
      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Already had ${service.name} done?`}
        consequence={`We’ll count from today. It shows here again in ${repeatMonths === 1 ? '1 month' : `${repeatMonths} months`}.${askedByMe ? ' This takes back your ask.' : ''}`}
        confirmLabel="Yes, it’s done"
        pendingLabel={done.isPaused ? OFFLINE_WAITING_LABEL : 'Saving…'}
        keepLabel="Not yet"
        busy={done.isPending}
        error={done.isError ? 'Couldn’t save that. Please try again.' : null}
        // Nothing to close on success: the row leaves the list, and this sheet with it.
        onConfirm={() => done.mutate(service.id)}
        data-testid="done-confirm"
      />
    </li>
  );
}

/**
 * What is due again (FEAT-054, ADR-0064), on Home under the group buys. Shown only when something
 * is: while it loads, or if it fails, Home looks as it always did. Asking is the same ask as on
 * Services, so the resident is in with one unit when the group buy opens (FEAT-050).
 */
export function DueServices() {
  const { data } = useDueServices();
  if (!data || data.length === 0) return null;
  return (
    <Card padding="none" surface="solid" className="col-span-2 p-[18px]" data-testid="due-services">
      <CardEyebrow className="flex items-center gap-1.5">
        <Icon name="refresh" size={14} strokeWidth={2.2} />
        Due again
      </CardEyebrow>
      <ul className="mt-3 flex flex-col gap-2.5">
        {data.map((due) => (
          <DueRow key={due.service.id} due={due} />
        ))}
      </ul>
    </Card>
  );
}
