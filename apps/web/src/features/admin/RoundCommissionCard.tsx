import { useState, type FormEvent } from 'react';
import type { AdminRoundDetailDto } from '@bulk/shared';
import { Button } from '../../components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { ConfirmSheet } from '../../components/ui/confirm-sheet';
import { Fact } from '../../components/ui/fact';
import { Field } from '../../components/ui/field';
import { Input } from '../../components/ui/input';
import { Notice } from '../../components/ui/notice';
import { OFFLINE_QUEUED_TEXT, OFFLINE_WAITING_LABEL } from '../../lib/offline';
import { errorMessage, formatDateTime, formatRupees } from './adminFormat';
import { commissionInput, formatCommissionRate, parseCommission } from './commission';
import { useUpdateCommission } from './useAdmin';

/** Settled amount bounds (integer ₹), mirroring the backend UpdateCommissionBody validation. */
const MIN_SETTLED = 1;
const MAX_SETTLED = 1_000_000_000;

/** "Commission for this job (%)": the assign form's field, and the card's when a rate is added later. */
export function JobCommissionField({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const parsed = parseCommission(value);
  return (
    <Field label="Commission for this job (%)" id={id} error={'error' in parsed ? parsed.error : null}>
      {(props) => (
        // Text, not number: a number input reports a mistyped value as empty, and empty means "none".
        <Input {...props} inputMode="decimal" autoComplete="off" placeholder="None" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

/** Save and Cancel, and what became of the save: the same for both of the card's forms. */
function FormFooter({ update, disabled, onCancel }: { update: ReturnType<typeof useUpdateCommission>; disabled: boolean; onCancel: () => void }) {
  return (
    <>
      <div className="flex gap-2">
        <Button type="submit" disabled={disabled || update.isPending}>
          {update.isPaused ? OFFLINE_WAITING_LABEL : update.isPending ? 'Saving…' : 'Save'}
        </Button>
        <Button variant="secondary" disabled={update.isPending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {update.isPaused && (
        <Notice tone="warn" data-testid="commission-offline">
          {OFFLINE_QUEUED_TEXT}
        </Notice>
      )}
      {update.isError && <Notice tone="error">{errorMessage(update.error)}</Notice>}
    </>
  );
}

function RateForm({ roundId, bps, onDone }: { roundId: string; bps: number | null; onDone: () => void }) {
  const update = useUpdateCommission(roundId);
  const [text, setText] = useState(() => commissionInput(bps));
  const parsed = parseCommission(text);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if ('error' in parsed) return;
    if (parsed.bps === bps) {
      onDone();
      return;
    }
    update.mutate({ bps: parsed.bps }, { onSuccess: onDone });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3" aria-label="Commission for this job" noValidate>
      <JobCommissionField id="commission-rate" value={text} onChange={setText} />
      <FormFooter update={update} disabled={'error' in parsed} onCancel={onDone} />
    </form>
  );
}

function SettleForm({ roundId, suggested, onDone }: { roundId: string; suggested: number; onDone: () => void }) {
  const update = useUpdateCommission(roundId);
  const [text, setText] = useState(() => (suggested > 0 ? String(suggested) : ''));
  const amount = Number(text);
  const valid = text.trim() !== '' && Number.isInteger(amount) && amount >= MIN_SETTLED && amount <= MAX_SETTLED;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    update.mutate({ settled: amount }, { onSuccess: onDone });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3" aria-label="Settle commission" noValidate>
      <Field label="Total the vendor has paid you (₹)" id="commission-settled" error={text !== '' && !valid ? 'Enter a whole number of rupees, 1 or more.' : null}>
        {(props) => (
          <Input
            {...props}
            type="number"
            inputMode="numeric"
            min={MIN_SETTLED}
            max={MAX_SETTLED}
            step={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      <FormFooter update={update} disabled={!valid} onCancel={onDone} />
    </form>
  );
}

/**
 * FEAT-056 (ADR-0066): what this job earns us, from the moment a vendor is assigned. The rate can be
 * added or changed later; once the job is delivered the commission can be settled, and that undone.
 */
export function RoundCommissionCard({ round }: { round: AdminRoundDetailDto }) {
  const undo = useUpdateCommission(round.id);
  const [editing, setEditing] = useState<'rate' | 'settle' | null>(null);
  const [confirmingUndo, setConfirmingUndo] = useState(false);
  const { commission } = round;
  if (!commission) return null;

  const { bps, earned, expected, settled, settledAt, outstanding } = commission;
  const delivered = round.status === 'DELIVERED' || round.status === 'RATED';
  const done = () => setEditing(null);

  return (
    <Card data-testid="commission-card">
      <CardHeader>
        <CardTitle>Commission</CardTitle>
        <CardDescription>
          What the vendor owes you for this job: earned on units marked as paid, once it is delivered. Residents never see it.
        </CardDescription>
      </CardHeader>

      {bps === null ? (
        <p className="text-body font-extrabold text-ink" data-testid="commission-none">
          No commission set
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Fact variant="plain" term="Rate" testId="commission-rate-shown">
              {formatCommissionRate(bps)}
            </Fact>
            <Fact variant="plain" term="Earned" testId="commission-earned">
              {formatRupees(earned)}
            </Fact>
            <Fact variant="plain" term="Still expected" testId="commission-expected">
              {formatRupees(expected)}
            </Fact>
            <Fact variant="plain" term="Settled" testId="commission-settled-shown">
              {settled === null ? 'Not yet' : formatRupees(settled)}
              {settledAt && <span className="block text-meta text-ink-muted">{formatDateTime(settledAt)}</span>}
            </Fact>
            <Fact variant="plain" term="Outstanding" testId="commission-outstanding">
              {formatRupees(outstanding)}
            </Fact>
          </dl>
          {outstanding < 0 && (
            <p className="mt-3 text-meta font-bold text-amber-ink" data-testid="commission-overpaid">
              The vendor has paid {formatRupees(-outstanding)} more than this job has earned so far.
            </p>
          )}
        </>
      )}

      <div className="mt-4">
        {editing === 'rate' ? (
          <RateForm roundId={round.id} bps={bps} onDone={done} />
        ) : editing === 'settle' ? (
          <SettleForm roundId={round.id} suggested={earned || (settled ?? 0)} onDone={done} />
        ) : (
          <div className="flex flex-wrap gap-2">
            {bps !== null && delivered && (
              <Button variant={settled === null ? 'primary' : 'secondary'} size="sm" disabled={undo.isPending} onClick={() => setEditing('settle')}>
                {settled === null ? 'Mark as settled' : 'Change settled amount'}
              </Button>
            )}
            <Button variant="secondary" size="sm" disabled={undo.isPending} onClick={() => setEditing('rate')}>
              {bps === null ? 'Add commission' : 'Change rate'}
            </Button>
            {settled !== null && (
              <Button
                variant="secondary"
                size="sm"
                disabled={undo.isPending}
                aria-haspopup="dialog"
                onClick={() => {
                  undo.reset();
                  setConfirmingUndo(true);
                }}
              >
                {undo.isPaused ? OFFLINE_WAITING_LABEL : undo.isPending ? 'Undoing…' : 'Undo settlement'}
              </Button>
            )}
          </div>
        )}
        {undo.isPaused && <Notice tone="warn">{OFFLINE_QUEUED_TEXT}</Notice>}
      </div>

      <ConfirmSheet
        open={confirmingUndo}
        onClose={() => setConfirmingUndo(false)}
        title="Undo this settlement?"
        consequence={`The ${formatRupees(settled ?? 0)} the vendor paid is removed from this job, and what it has earned shows as outstanding again.`}
        confirmLabel="Yes, undo it"
        pendingLabel={undo.isPaused ? OFFLINE_WAITING_LABEL : 'Undoing…'}
        keepLabel="Keep it settled"
        busy={undo.isPending}
        error={undo.isError ? errorMessage(undo.error) : null}
        onConfirm={() => undo.mutate({ settled: null }, { onSuccess: () => setConfirmingUndo(false) })}
        data-testid="undo-settlement-confirm"
      />
    </Card>
  );
}
