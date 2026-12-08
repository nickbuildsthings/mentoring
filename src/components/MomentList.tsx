import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../auth/AuthProvider';
import { usePartnership } from '../auth/PartnershipContext';
import {
  useArchive,
  useCreate,
  useObjectives,
  useOutOfDepthComments,
  useSessionMoments,
  useSessions,
  useSetMomentSessions,
  useToggleMomentDiscussNext,
  useUpdate,
} from '../data/hooks';
import { formatDay, formatInstant, labels } from '../lib/format';
import type { MomentCommentKind, OutOfDepthComment, OutOfDepthMoment } from '../lib/types';
import { MomentDialog } from './MomentDialog';
import { Badge, EmptyState, Text, TextArea, useNames } from './ui';

function MomentSessionLinker({
  momentId,
  linkedSessionIds,
  onClose,
}: {
  momentId: string;
  linkedSessionIds: string[];
  onClose: () => void;
}) {
  const sessions = useSessions().data ?? [];
  const setMomentSessions = useSetMomentSessions();
  const [selected, setSelected] = useState<string[]>([...linkedSessionIds].sort());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const linkable = [...sessions]
    .reverse()
    .filter((s) => !s.archived_at || selected.includes(s.id));

  const toggle = (sid: string) => {
    setSelected((prev) => (prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]).sort());
  };

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await setMomentSessions.mutateAsync({
        momentId,
        sessionIds: selected,
        current: linkedSessionIds,
      });
      onClose();
    } catch {
      setErr('Could not update session links. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="session-linker">
      <p className="small" style={{ margin: '0 0 0.35rem' }}>
        <strong>Link to sessions</strong>
      </p>
      {linkable.length === 0 ? (
        <p className="muted small">
          No sessions yet. <Link to="/sessions/new">Plan a session</Link> first.
        </p>
      ) : (
        <ul className="plain" style={{ maxHeight: '180px', overflowY: 'auto', marginBottom: '0.5rem' }}>
          {linkable.map((s) => (
            <li key={s.id}>
              <label className="check small">
                <input
                  type="checkbox"
                  checked={selected.includes(s.id)}
                  onChange={() => toggle(s.id)}
                />
                {formatInstant(s.scheduled_at)}
                {s.title ? ` — ${s.title}` : ''}{' '}
                <span className="muted">({labels.session[s.status]})</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="notice notice-bad small" role="alert">{err}</p>}
      <div className="row">
        {linkable.length > 0 && (
          <button type="button" className="btn btn-primary small-btn" disabled={busy} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save links'}
          </button>
        )}
        <button type="button" className="btn btn-ghost small-btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function MomentCommentsSection({ momentId }: { momentId: string }) {
  const me = useMe();
  const { myRole } = usePartnership();
  const name = useNames();
  const allComments = useOutOfDepthComments().data ?? [];
  const createComment = useCreate<OutOfDepthComment>('out_of_depth_comments');
  const updateComment = useUpdate<OutOfDepthComment>('out_of_depth_comments');
  const archiveComment = useArchive<OutOfDepthComment>('out_of_depth_comments');

  const isMentor = myRole === 'mentor';
  const [openForm, setOpenForm] = useState(false);
  const [kind, setKind] = useState<MomentCommentKind>(isMentor ? 'advice' : 'comment');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editKind, setEditKind] = useState<MomentCommentKind>('comment');
  const [editText, setEditText] = useState('');

  const comments = allComments.filter((c) => c.moment_id === momentId && !c.archived_at);
  const hasAdvice = comments.some((c) => c.kind === 'advice');

  const startNew = () => {
    setKind(isMentor ? 'advice' : 'comment');
    setErr(null);
    setOpenForm(true);
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await createComment.mutateAsync({
        moment_id: momentId,
        kind: isMentor ? kind : 'comment',
        content: text.trim(),
      });
      setText('');
      setOpenForm(false);
    } catch {
      setErr('Could not save your response. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (c: OutOfDepthComment) => {
    setEditingId(c.id);
    setEditKind(c.kind);
    setEditText(c.content);
    setErr(null);
  };

  const saveEdit = async (e: React.FormEvent, c: OutOfDepthComment) => {
    e.preventDefault();
    if (!editText.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await updateComment.mutateAsync({
        id: c.id,
        version: c.version,
        patch: {
          kind: isMentor ? editKind : 'comment',
          content: editText.trim(),
        },
      });
      setEditingId(null);
    } catch {
      setErr('Could not update that note — it may have changed elsewhere. Reload and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="comments-box">
      {comments.length > 0 && (
        <ul className="plain comment-list">
          {comments.map((c) => {
            const isEditing = editingId === c.id;
            return (
              <li
                key={c.id}
                className={`comment-item${c.kind === 'advice' ? ' comment-advice' : ''}`}
              >
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div className="row">
                    {c.kind === 'advice' && <Badge status="advice" label={labels.momentComment.advice} tone="good" />}
                    <strong className="small">{name(c.created_by)}</strong>
                    <span className="muted small">
                      {formatInstant(c.created_at)}
                      {c.version > 1 && ' · edited'}
                    </span>
                  </div>
                  {c.created_by === me.id && !isEditing && (
                    <div className="row">
                      <button
                        type="button"
                        className="btn-link small muted"
                        onClick={() => startEdit(c)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn-link small muted"
                        onClick={async () => {
                          setErr(null);
                          try {
                            await archiveComment(c, true);
                          } catch {
                            setErr('Could not remove that note. Please try again.');
                          }
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <form onSubmit={(e) => void saveEdit(e, c)} className="comment-form">
                    {isMentor && (
                      <div className="seg" role="group" aria-label="Entry type" style={{ marginTop: '0.4rem' }}>
                        {(['advice', 'comment'] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            className="btn btn-seg small-btn"
                            aria-pressed={editKind === k}
                            onClick={() => setEditKind(k)}
                          >
                            {k === 'advice' ? '★ Advice' : '💬 Comment'}
                          </button>
                        ))}
                      </div>
                    )}
                    <TextArea
                      label={editKind === 'advice' ? 'Mentor advice' : 'Comment'}
                      value={editText}
                      rows={3}
                      required
                      maxLength={10000}
                      onChange={setEditText}
                    />
                    <div className="row">
                      <button type="submit" className="btn btn-primary small-btn" disabled={busy || !editText.trim()}>
                        {busy ? 'Saving…' : 'Save'}
                      </button>
                      <button type="button" className="btn btn-ghost small-btn" onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <Text>{c.content}</Text>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {err && <p className="notice notice-bad small" role="alert">{err}</p>}

      {!openForm ? (
        <button
          type="button"
          className={isMentor && !hasAdvice ? 'btn btn-primary small-btn' : 'btn btn-ghost small-btn'}
          onClick={startNew}
          style={{ marginTop: comments.length > 0 ? '0.4rem' : 0 }}
        >
          {isMentor ? '+ Add advice or comment' : '💬 Add comment or follow-up'}
        </button>
      ) : (
        <form onSubmit={(e) => void submitComment(e)} className="comment-form" style={{ marginTop: '0.5rem' }}>
          {isMentor && (
            <div className="seg" role="group" aria-label="Response type">
              <button
                type="button"
                className="btn btn-seg small-btn"
                aria-pressed={kind === 'advice'}
                onClick={() => setKind('advice')}
              >
                ★ Advice
              </button>
              <button
                type="button"
                className="btn btn-seg small-btn"
                aria-pressed={kind === 'comment'}
                onClick={() => setKind('comment')}
              >
                💬 Comment / question
              </button>
            </div>
          )}
          <TextArea
            label={
              isMentor
                ? kind === 'advice'
                  ? 'Your advice'
                  : 'Your comment or question'
                : 'Follow-up comment or question'
            }
            value={text}
            rows={3}
            required
            maxLength={10000}
            onChange={setText}
            placeholder={
              isMentor
                ? kind === 'advice'
                  ? 'Share practical advice, perspective, or approaches to try next time…'
                  : 'Ask a clarifying question or share an observation…'
                : 'Share a follow-up thought, question, or how the advice helped…'
            }
          />
          <div className="row">
            <button type="submit" className="btn btn-primary small-btn" disabled={busy || !text.trim()}>
              {busy ? 'Posting…' : isMentor && kind === 'advice' ? 'Post advice' : 'Post comment'}
            </button>
            <button type="button" className="btn btn-ghost small-btn" onClick={() => setOpenForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function MomentList({
  moments,
  empty,
  showLinks = true,
  currentSessionId,
}: {
  moments: OutOfDepthMoment[];
  empty?: React.ReactNode;
  showLinks?: boolean;
  currentSessionId?: string;
}) {
  const me = useMe();
  const name = useNames();
  const objectives = useObjectives().data ?? [];
  const sessions = useSessions().data ?? [];
  const allSessionMoments = useSessionMoments().data ?? [];
  const allComments = useOutOfDepthComments().data ?? [];
  const archive = useArchive<OutOfDepthMoment>('out_of_depth_moments');
  const toggleDiscuss = useToggleMomentDiscussNext();
  const [editing, setEditing] = useState<OutOfDepthMoment | null>(null);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (!moments.length) return <>{empty ?? <EmptyState title="No out-of-depth moments recorded yet" />}</>;

  return (
    <>
      {message && <p className="notice notice-bad" role="alert">{message}</p>}
      <ul className="cards">
        {moments.map((m) => {
          const mine = m.created_by === me.id;
          const objective = objectives.find((o) => o.id === m.objective_id);
          const linkedSessionIds = allSessionMoments
            .filter((l) => l.moment_id === m.id)
            .map((l) => l.session_id);
          const linkedSessions = sessions
            .filter((s) => linkedSessionIds.includes(s.id) && s.id !== currentSessionId)
            .sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at));
          const adviceCount = allComments.filter(
            (c) => c.moment_id === m.id && !c.archived_at && c.kind === 'advice',
          ).length;

          return (
            <li key={m.id} className={`card${m.archived_at ? ' card-archived' : ''}`}>
              <div className="card-top">
                <strong>{m.title}</strong>
                <span className="badges">
                  {!m.archived_at && adviceCount > 0 && (
                    <Badge
                      status="advice"
                      label={adviceCount === 1 ? 'Advice added' : `${adviceCount} pieces of advice`}
                      tone="good"
                    />
                  )}
                  {!m.archived_at && adviceCount === 0 && (
                    <Badge status="awaiting" label="Awaiting advice" tone="warm" />
                  )}
                  {m.discuss_next && <Badge status="planned" label="Discuss next session" tone="good" />}
                  {m.archived_at && <Badge status="closed" label="Archived" tone="plain" />}
                </span>
              </div>

              <p className="muted small">
                {formatDay(m.occurred_on)} · {name(m.created_by)}
                {m.version > 1 && ` · edited ${formatInstant(m.updated_at)}`}
              </p>

              <div className="moment-block">
                <h4>What happened</h4>
                <Text>{m.what_happened}</Text>
              </div>

              <div className="moment-block">
                <h4>Why I felt out of my depth</h4>
                <Text>{m.why_out_of_depth}</Text>
              </div>

              {m.how_handled && (
                <div className="moment-block">
                  <h4>How I responded / what would help</h4>
                  <Text>{m.how_handled}</Text>
                </div>
              )}

              {showLinks && (objective || linkedSessions.length > 0) && (
                <p className="small">
                  {objective && <>Objective: <Link to={`/objectives/${objective.id}`}>{objective.title}</Link></>}
                  {objective && linkedSessions.length > 0 && ' · '}
                  {linkedSessions.length > 0 && (
                    <>
                      {linkedSessions.length === 1 ? 'Session: ' : 'Sessions: '}
                      {linkedSessions.map((s, idx) => (
                        <span key={s.id}>
                          {idx > 0 && ', '}
                          <Link to={`/sessions/${s.id}`}>
                            {formatInstant(s.scheduled_at)}
                            {s.title ? ` (${s.title})` : ''}
                          </Link>
                        </span>
                      ))}
                    </>
                  )}
                </p>
              )}

              <div className="row" style={{ marginTop: '0.5rem' }}>
                {mine ? (
                  <>
                    <button type="button" className="btn small-btn" onClick={() => setEditing(m)}>Edit</button>
                    <button
                      type="button"
                      className="btn btn-ghost small-btn"
                      onClick={async () => {
                        setMessage(null);
                        try {
                          await archive(m, !m.archived_at);
                        } catch {
                          setMessage('Couldn’t update that item. Please try again.');
                        }
                      }}
                    >
                      {m.archived_at ? 'Restore' : 'Archive'}
                    </button>
                  </>
                ) : (
                  <span className="muted small">Recorded by {name(m.created_by)}</span>
                )}

                {!m.archived_at && (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost small-btn"
                      onClick={() => setLinkingId((prev) => (prev === m.id ? null : m.id))}
                    >
                      {linkedSessionIds.length > 0
                        ? `Sessions (${linkedSessionIds.length})`
                        : 'Link to session'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost small-btn"
                      onClick={async () => {
                        setMessage(null);
                        try {
                          await toggleDiscuss.mutateAsync({ momentId: m.id, discussNext: !m.discuss_next });
                        } catch {
                          setMessage('Couldn’t update session flag. Please try again.');
                        }
                      }}
                    >
                      {m.discuss_next ? '✓ Flagged for next session' : 'Flag for next session'}
                    </button>
                  </>
                )}
              </div>

              {linkingId === m.id && !m.archived_at && (
                <MomentSessionLinker
                  momentId={m.id}
                  linkedSessionIds={linkedSessionIds}
                  onClose={() => setLinkingId(null)}
                />
              )}

              {!m.archived_at && <MomentCommentsSection momentId={m.id} />}
            </li>
          );
        })}
      </ul>
      {editing && (
        <MomentDialog
          moment={moments.find((x) => x.id === editing.id) ?? editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
