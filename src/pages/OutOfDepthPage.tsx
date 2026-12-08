import { useState } from 'react';
import { usePartnership } from '../auth/PartnershipContext';
import { NewMomentButton } from '../components/MomentDialog';
import { MomentList } from '../components/MomentList';
import { EmptyState, LoadError, PageHeader, Spinner } from '../components/ui';
import {
  useObjectives,
  useOutOfDepthComments,
  useOutOfDepthMoments,
  useSessionMoments,
  useSessions,
} from '../data/hooks';
import { formatInstant } from '../lib/format';

type AdviceFilter = 'all' | 'awaiting' | 'advised' | 'discuss_next';

export function OutOfDepthPage() {
  const { myRole, partnerName } = usePartnership();
  const moments = useOutOfDepthMoments();
  const comments = useOutOfDepthComments().data ?? [];
  const objectives = useObjectives().data ?? [];
  const sessions = useSessions().data ?? [];
  const sessionMoments = useSessionMoments().data ?? [];
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<AdviceFilter>('all');
  const [objective, setObjective] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [archived, setArchived] = useState(false);

  if (moments.isPending) return <Spinner />;
  if (moments.isError) return <LoadError error={moments.error} retry={() => void moments.refetch()} />;

  const isMentor = myRole === 'mentor';
  const needle = q.trim().toLowerCase();

  const sorted = [...moments.data].sort(
    (a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at),
  );

  const hasAdvice = (momentId: string) =>
    comments.some((c) => c.moment_id === momentId && !c.archived_at && c.kind === 'advice');

  const awaitingCount = sorted.filter((m) => !m.archived_at && !hasAdvice(m.id)).length;

  const list = sorted
    .filter((m) => (archived ? !!m.archived_at : !m.archived_at))
    .filter((m) => {
      if (status === 'awaiting') return !hasAdvice(m.id);
      if (status === 'advised') return hasAdvice(m.id);
      if (status === 'discuss_next') return Boolean(m.discuss_next);
      return true;
    })
    .filter((m) => !objective || m.objective_id === objective)
    .filter((m) => !sessionId || sessionMoments.some((l) => l.moment_id === m.id && l.session_id === sessionId))
    .filter((m) => {
      if (!needle) return true;
      const momentComments = comments
        .filter((c) => c.moment_id === m.id && !c.archived_at)
        .map((c) => c.content);
      return [m.title, m.what_happened, m.why_out_of_depth, m.how_handled ?? '', ...momentComments].some((s) =>
        s.toLowerCase().includes(needle),
      );
    });

  return (
    <>
      <PageHeader title="Out of depth">
        <NewMomentButton
          className={isMentor ? 'btn' : 'btn btn-primary'}
          label={isMentor ? 'Log a moment' : 'Record a moment'}
        />
      </PageHeader>

      <p className="muted">
        {isMentor
          ? `Moments where ${partnerName} felt out of their depth — what happened and why — so you can share comments, perspective and practical advice.`
          : 'Capture moments where you felt out of your depth — what happened and why it felt hard — so your mentor can add comments and practical advice.'}
      </p>

      {isMentor && awaitingCount > 0 && !archived && status !== 'awaiting' && (
        <div className="notice notice-warm row" style={{ justifyContent: 'space-between' }} role="region" aria-label="Moments awaiting advice">
          <p className="small">
            <strong>
              {awaitingCount} moment{awaitingCount === 1 ? '' : 's'} awaiting your advice.
            </strong>{' '}
            Add perspective or practical next steps directly on each card below.
          </p>
          <button type="button" className="btn small-btn" onClick={() => setStatus('awaiting')}>
            Filter awaiting advice
          </button>
        </div>
      )}

      <div className="filters" role="search">
        <label>
          Search moments
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Keywords in moments, comments or advice…"
          />
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as AdviceFilter)}>
            <option value="all">All moments</option>
            <option value="awaiting">Awaiting advice</option>
            <option value="advised">Advice added</option>
            <option value="discuss_next">Flagged for next session</option>
          </select>
        </label>
        <label>
          Objective
          <select value={objective} onChange={(e) => setObjective(e.target.value)}>
            <option value="">Any</option>
            {objectives.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Session
          <select value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
            <option value="">Any</option>
            {[...sessions].reverse().map((s) => (
              <option key={s.id} value={s.id}>
                {formatInstant(s.scheduled_at)}
                {s.title ? ` — ${s.title}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived
        </label>
      </div>

      <MomentList
        moments={list}
        empty={
          <EmptyState
            title={archived ? 'No archived moments' : 'No out-of-depth moments recorded yet'}
            action={
              !archived && !q && status === 'all' && !objective && !sessionId ? (
                <NewMomentButton
                  className="btn btn-primary"
                  label={isMentor ? 'Log a moment' : 'Record your first moment'}
                />
              ) : undefined
            }
          >
            {archived
              ? 'Archived moments can be restored by their author.'
              : isMentor
                ? `When ${partnerName} records a moment where they felt stretched or out of their depth, it will appear here ready for your comments and advice.`
                : 'Feeling out of your depth is often where the biggest growth happens. Record what happened and why so you and your mentor can unpack it together.'}
          </EmptyState>
        }
      />
    </>
  );
}
