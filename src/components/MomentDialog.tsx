import { useMemo, useState } from 'react';
import { useCreate, useObjectives, useSessionMoments, useSessions, useSetMomentSessions, useUpdate } from '../data/hooks';
import { formatInstant, todayLondon } from '../lib/format';
import type { OutOfDepthMoment } from '../lib/types';
import { ConflictBanner, Modal, SaveBar, Select, SharedNotice, Spinner, TextArea, TextInput } from './ui';
import { useEditor } from './useEditor';

interface Draft {
  title: string;
  occurred_on: string;
  what_happened: string;
  why_out_of_depth: string;
  how_handled: string;
  objective_id: string;
  session_ids: string[];
  discuss_next: boolean;
}

export interface MomentDefaults {
  objective_id?: string;
  session_id?: string;
}

const nul = (s: string) => (s.trim() === '' ? null : s.trim());

export function MomentDialog({
  moment,
  defaults,
  onClose,
}: {
  moment?: OutOfDepthMoment;
  defaults?: MomentDefaults;
  onClose: () => void;
}) {
  const sessionMomentsQuery = useSessionMoments();
  if (moment && sessionMomentsQuery.isPending) {
    return (
      <Modal title="Edit out-of-depth moment" onClose={onClose}>
        <Spinner />
      </Modal>
    );
  }
  return <MomentDialogForm moment={moment} defaults={defaults} onClose={onClose} />;
}

function MomentDialogForm({
  moment,
  defaults,
  onClose,
}: {
  moment?: OutOfDepthMoment;
  defaults?: MomentDefaults;
  onClose: () => void;
}) {
  const objectives = useObjectives().data ?? [];
  const sessions = useSessions().data ?? [];
  const allSessionMoments = useSessionMoments().data ?? [];
  const create = useCreate<OutOfDepthMoment>('out_of_depth_moments');
  const patch = useUpdate<OutOfDepthMoment>('out_of_depth_moments');
  const setMomentSessions = useSetMomentSessions();

  const currentSessionIds = useMemo(
    () =>
      moment
        ? allSessionMoments
            .filter((l) => l.moment_id === moment.id)
            .map((l) => l.session_id)
            .sort()
        : [],
    [allSessionMoments, moment],
  );

  const toDraft = useMemo(
    () => (m: OutOfDepthMoment | undefined): Draft => ({
      title: m?.title ?? '',
      occurred_on: m?.occurred_on ?? todayLondon(),
      what_happened: m?.what_happened ?? '',
      why_out_of_depth: m?.why_out_of_depth ?? '',
      how_handled: m?.how_handled ?? '',
      objective_id: m?.objective_id ?? defaults?.objective_id ?? '',
      session_ids: m ? currentSessionIds : defaults?.session_id ? [defaults.session_id] : [],
      discuss_next: m?.discuss_next ?? false,
    }),
    [currentSessionIds, defaults?.objective_id, defaults?.session_id],
  );

  const editor = useEditor<Draft, OutOfDepthMoment>({
    record: moment,
    toDraft,
    save: async (d, base) => {
      const values = {
        title: d.title.trim(),
        occurred_on: d.occurred_on,
        what_happened: d.what_happened.trim(),
        why_out_of_depth: d.why_out_of_depth.trim(),
        how_handled: nul(d.how_handled),
        objective_id: d.objective_id || null,
        session_id: d.session_ids[0] ?? null,
        discuss_next: d.discuss_next,
      };
      const saved = base
        ? await patch.mutateAsync({ id: base.id, patch: values, version: base.version })
        : await create.mutateAsync(values);
      try {
        await setMomentSessions.mutateAsync({
          momentId: saved.id,
          sessionIds: d.session_ids,
          current: base ? currentSessionIds : [],
        });
      } catch (err) {
        editor.adoptRecord(saved);
        throw err;
      }
      return saved;
    },
    onSaved: onClose,
  });

  const d = editor.draft;
  const canSubmit = d.title.trim() !== '' && d.what_happened.trim() !== '' && d.why_out_of_depth.trim() !== '';

  const availableSessions = [...sessions]
    .reverse()
    .filter((s) => (!s.archived_at || d.session_ids.includes(s.id)) && !d.session_ids.includes(s.id));

  const addSession = (sid: string) => {
    if (!sid || d.session_ids.includes(sid)) return;
    editor.set('session_ids', [...d.session_ids, sid].sort());
  };

  const removeSession = (sid: string) => {
    editor.set('session_ids', d.session_ids.filter((x) => x !== sid));
  };

  return (
    <Modal title={moment ? 'Edit out-of-depth moment' : 'Record an out-of-depth moment'} onClose={onClose} dirty={editor.dirty}>
      <form onSubmit={(e) => { e.preventDefault(); void editor.submit(); }}>
        <SharedNotice />
        <ConflictBanner
          editor={editor}
          fields={[
            { label: 'Title', read: (r) => r.title, draftRead: (x) => x.title },
            { label: 'Date', read: (r) => r.occurred_on, draftRead: (x) => x.occurred_on },
            { label: 'What happened', read: (r) => r.what_happened, draftRead: (x) => x.what_happened },
            { label: 'Why I felt out of my depth', read: (r) => r.why_out_of_depth, draftRead: (x) => x.why_out_of_depth },
            { label: 'How I responded / what would help', read: (r) => r.how_handled ?? '', draftRead: (x) => x.how_handled },
          ]}
        />

        <div className="grid2">
          <TextInput
            label="Short title"
            value={d.title}
            required
            maxLength={200}
            placeholder="e.g. Leading the incident review with senior stakeholders"
            onChange={(v) => editor.set('title', v)}
          />
          <TextInput
            label="When it happened"
            type="date"
            value={d.occurred_on}
            required
            onChange={(v) => editor.set('occurred_on', v)}
          />
        </div>

        <TextArea
          label="What happened?"
          hint="Describe the situation, who was involved, and what took place."
          value={d.what_happened}
          required
          rows={4}
          maxLength={10000}
          onChange={(v) => editor.set('what_happened', v)}
        />

        <TextArea
          label="Why did you feel out of your depth?"
          hint="What felt unfamiliar, overwhelming, or beyond your current comfort zone?"
          value={d.why_out_of_depth}
          required
          rows={4}
          maxLength={10000}
          onChange={(v) => editor.set('why_out_of_depth', v)}
        />

        <TextArea
          label="How you responded & what advice would help (optional)"
          hint="What did you do in the moment, or is there a specific question you’d like your mentor’s advice on?"
          value={d.how_handled}
          rows={3}
          maxLength={5000}
          onChange={(v) => editor.set('how_handled', v)}
        />

        <Select
          label="Linked objective (optional)"
          value={d.objective_id}
          onChange={(v) => editor.set('objective_id', v)}
          options={[
            { value: '', label: 'None' },
            ...objectives
              .filter((o) => !o.archived_at || o.id === d.objective_id)
              .map((o) => ({ value: o.id, label: o.title })),
          ]}
        />

        <fieldset>
          <legend>Linked sessions (optional)</legend>
          <p className="hint">Link this moment to one or more mentoring sessions where you plan to discuss it or discussed it.</p>
          {d.session_ids.length > 0 && (
            <ul className="plain" style={{ marginBottom: '0.5rem' }}>
              {d.session_ids.map((sid) => {
                const s = sessions.find((x) => x.id === sid);
                return (
                  <li key={sid} className="row" style={{ justifyContent: 'space-between', padding: '0.2rem 0', borderBottom: '1px solid var(--mist)' }}>
                    <span className="small">
                      {s ? `${formatInstant(s.scheduled_at)}${s.title ? ` — ${s.title}` : ''}` : sid}
                    </span>
                    <button type="button" className="btn-link small muted" onClick={() => removeSession(sid)}>
                      Unlink
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <Select
            label="Add a session link"
            value=""
            onChange={addSession}
            options={[
              { value: '', label: availableSessions.length ? 'Select a session to link…' : 'No more sessions available' },
              ...availableSessions.map((s) => ({
                value: s.id,
                label: `${formatInstant(s.scheduled_at)}${s.title ? ` — ${s.title}` : ''}`,
              })),
            ]}
          />
        </fieldset>

        <label className="check">
          <input
            type="checkbox"
            checked={d.discuss_next}
            onChange={(e) => editor.set('discuss_next', e.target.checked)}
          />
          Bring this up in our next mentoring session
        </label>

        <SaveBar editor={editor} label={moment ? 'Save moment' : 'Record moment'} disabled={!canSubmit} />
      </form>
    </Modal>
  );
}

export function NewMomentButton({
  defaults,
  label = 'Record out-of-depth moment',
  className = 'btn',
}: {
  defaults?: MomentDefaults;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <MomentDialog defaults={defaults} onClose={() => setOpen(false)} />}
    </>
  );
}
