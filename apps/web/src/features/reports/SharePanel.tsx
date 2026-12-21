import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ShareLink } from '@rental-record/contracts';
import { api, errorMessage } from '../../api/client';
import { Modal } from '../../components/Modal';
import { dateTime } from './format';
import s from '../../styles/App.module.css';

export function SharePanel({ reportId, timeZone }: { reportId: string; timeZone: string }) {
  const query = useQuery({
    queryKey: ['shares', reportId],
    queryFn: () => api<{ shareLinks: ShareLink[] }>(`/reports/${reportId}/share-links`),
  });
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(7);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [newLink, setNewLink] = useState('');
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const active = query.data?.shareLinks.find(
    (link) => !link.revokedAt && new Date(link.expiresAt).getTime() > Date.now(),
  );
  return (
    <section className={`${s.sharePanel} no-print`}>
      <div className={s.sectionHeader}>
        <div>
          <h2>Share this version</h2>
          <p className={s.muted}>
            {active
              ? `Link expires ${dateTime(active.expiresAt, timeZone)}.`
              : 'A link gives read-only access to this report and its photos.'}
          </p>
        </div>
        <div className={s.actions}>
          <button
            className={s.secondary}
            disabled={busy || query.isPending || Boolean(query.error)}
            onClick={() => {
              setOpen(true);
              setConfirmed(false);
              setError('');
            }}
          >
            {active ? 'Replace share link' : 'Create share link'}
          </button>
          {active && (
            <button
              className={s.dangerLink}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await api(`/share-links/${active.id}`, { method: 'DELETE' });
                  setNewLink('');
                  await query.refetch();
                } catch (reason) {
                  setError(errorMessage(reason));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Stop sharing
            </button>
          )}
        </div>
      </div>
      {query.error && (
        <p role="alert" className={s.error}>
          {errorMessage(query.error)}{' '}
          <button className={s.textButton} onClick={() => void query.refetch()}>
            Retry
          </button>
        </p>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {newLink && (
        <div className={s.copyLink}>
          <label className={s.field}>
            New share link
            <input
              ref={input}
              value={newLink}
              readOnly
              onFocus={(event) => event.target.select()}
            />
          </label>
          <button
            className={s.secondary}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(newLink);
                setCopied(true);
              } catch {
                input.current?.focus();
                input.current?.select();
                setCopied(false);
              }
            }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <p className={s.smallNote}>
            Copy this link now. To retrieve a link later, create a replacement.
          </p>
        </div>
      )}
      {active && (
        <p className={s.smallNote}>
          Stopping sharing blocks new requests. Copies already downloaded by someone else remain
          with them.
        </p>
      )}
      {open && (
        <Modal title="Create a share link" onClose={() => setOpen(false)}>
          <p>Anyone with this link can read this version and view its photos.</p>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError('');
              try {
                const result = await api<{ shareLink: ShareLink; token: string; url: string }>(
                  `/reports/${reportId}/share-links`,
                  { method: 'POST', body: { expiresInDays: days } },
                );
                setNewLink(result.url);
                setCopied(false);
                await query.refetch();
                setOpen(false);
              } catch (reason) {
                setError(errorMessage(reason));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className={s.field}>
              Link expires after
              <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
                <option value={1}>1 day</option>
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
              </select>
            </label>
            <label className={s.confirmCheck}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                required
              />
              <span>I have checked the address, notes, and photos included in this report.</span>
            </label>
            {active && <p>The current link will stop working when the new one is created.</p>}
            {error && (
              <p role="alert" className={s.error}>
                {error}
              </p>
            )}
            <div className={s.actions}>
              <button className={s.primary} disabled={!confirmed || busy}>
                {busy ? 'Creating…' : 'Create link'}
              </button>
              <button type="button" className={s.secondary} onClick={() => setOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
