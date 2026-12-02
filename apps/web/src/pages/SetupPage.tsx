import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ROOM_LABELS, ROOM_TYPES, type RoomType, type StaySetup } from '@rental-record/contracts';
import { api, errorMessage } from '../api/client';
import { ErrorPanel, Loading } from '../components/Feedback';
import { PageHeading } from '../components/PageHeading';
import { StayForm } from '../components/StayForm';
import { Modal } from '../components/Modal';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import s from '../styles/App.module.css';

export function SetupPage() {
    const { stayId } = useParams();
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: ['setup', stayId],
        queryFn: () => api<StaySetup>(`/stays/${stayId}/setup`),
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [roomType, setRoomType] = useState<RoomType>('bedroom');
    const [roomName, setRoomName] = useState('');
    const [editing, setEditing] = useState<{
        kind: 'room' | 'item';
        id: string;
        original: string;
        value: string;
    } | null>(null);
    const [addingItem, setAddingItem] = useState<{ roomId: string; value: string } | null>(null);
    const [removing, setRemoving] = useState<{
        kind: 'room' | 'item';
        id: string;
        name: string;
    } | null>(null);
    useUnsavedChanges(
        Boolean(roomName || editing?.value !== editing?.original || addingItem?.value) && !busy,
    );
    if (query.isPending) return <Loading />;
    if (query.error) return <ErrorPanel error={query.error} retry={() => void query.refetch()} />
    const { stay, rooms, inspection, editable } = query.data;
    async function change(path: string, method: string, body: Record<string, unknown> = {}) {
        setBusy(true);
        setError('');
        try {
            await api(path, { method, body: {...body, expectedEditVersion: inspection.editVersion } });
            setEditing(null);
            setAddingItem(null);
            setRemoving(null);
            setRoomName('');
            await query.refetch();
            await queryClient.invalidateQueries({ queryKey: ['inspection', inspection.id] });
        } catch (reason) {
            setError(errorMessage(reason));
        } finally {
            setBusy(false);
        }
    }
    return (
        <>
          <PageHeading
            title="Record details"
            description={stay.title}
            back={{ to: `/stays/${stay.id}`, label: 'Record overview' }}
          >
            <Link className={s.primary} to={`/inspections/${inspection.id}`}>
                Open move-in checklist
            </Link>
          </PageHeading>
          <div className={s.setupGrid}>
            <section className={s.panel}>
                <h2>Home details</h2>
                <StayForm
                    stay={stay}
                    frozen={inspection.reportCount > 0}
                    readOnly={Boolean(stay.archivedAt)}
                    onSave={async (values) => {
                        const { roomTypes: _rooms, ...fields } = values;
                        await api(`/stays/${stay.id}`, {
                            method: 'PATCH',
                            body: inspection.reportCount > 0 ? { title: fields.title } : fields,
                        });
                        await queryClient.invalidateQueries({ queryKey: ['stay', stay.id ]});
                        await query.refetch();
                    }}
                />
            </section>
            <section className={s.panel}>
                <div className={s.sectionHeader}>
                    <h2>Rooms and items</h2>
                    <span className={s.badge}>{rooms.length} rooms</span>
                </div>
                <p className={s.muted}>
                    {editable
                      ? 'Adjust this checklist before completing the first report.'
                      : 'The checklist is fixed after the first report.'}
                </p>
                {error && (
                    <p role="alert" className={s.error}>
                        {error}
                    </p>
                )}
                <div className={s.roomSetupList}>
                    {rooms.map((room) => (
                        <section key={room.id} className={s.roomSetup}>
                            <div className={s.sectionHeader}>
                                <h3>{room.name}</h3>
                                {editable && (
                                    <div className={s.actions}>
                                      <button
                                        className={s.textButton}
                                        disabled={busy}
                                        onClick={() =>
                                            setEditing({
                                                kind: 'room',
                                                id: room.id,
                                                original: room.name,
                                                value: room.name,
                                            })
                                        }
                                     >
                                      Rename
                                     </button>
                                     <button
                                        className={s.dangerLink}
                                        disabled={busy}
                                        onClick={() => setRemoving({ kind: 'room', id: room.id, name: room.name })}
                                    >
                                        Remove
                                    </button>
                               </div>
                            )}
                        </div>
                        <ul className = {s.itemSetupList}>
                            {room.items.map((item) => (
                                <li key={item.id}>
                                    <span>{item.name}</span>
                                    {editable && (
                                        <div className={s.actions}>
                                            <button
                                              className={s.textButton}
                                              disabled={busy}
                                              aria-label={`Rename ${room.name} ${item.name}`}
                                              onClick={() =>
                                                setEditing({
                                                    kind: 'item',
                                                    id: item.id,
                                                    original: item.name,
                                                    value: item.name,
                                                })
                                              }
                                            >
                                                Rename
                                            </button>
                                            <button
                                                className={s.dangerLink}
                                                disabled={busy}
                                                aria-label={`Remove ${room.name} ${item.name}`}
                                                onClick={() =>
                                                    setRemoving({ kind: 'item', id: item.id, name: item.name })
                                                }
                                            >
                                              Remove
                                            </button>
                                        </div>
                                    )}
                                </li>
                            ))}
                        </ul>
                        {editable &&
                            (addingItem?.roomId === room.id ? (
                                <form
                                    className={s.inlineForm}
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        void change(`/rooms/${room.id}/items`, 'POST', { name: addingItem.value });
                                    }}
                                >
                                    <label className={s.field}>
                                        Item name
                                        <input
                                            value={addingItem.value}
                                            onChange={(event) =>
                                                setAddingItem({ roomId: room.id, value: event.target.value })
                                            }
                                            maxLength={80}
                                            required
                                            autoFocus
                                        />
                                    </label>
                                    <div className={s.actions}>
                                        <button className={s.secondary} disabled={busy}>
                                            Add item
                                        </button>
                                        <button
                                            type="button"
                                            className={s.textButton}
                                            onClick={() => setAddingItem(null)}
                                        >
                                          Cancel
                                        </button>
                                    </div>
                                </form>
                            ) : (
                                <button
                                    className={s.textButton}
                                    disabled={busy}
                                    onClick={() => setAddingItem({ roomId: room.id, value: '' })}
                                >
                                    + Add item
                                </button>
                            ))}
                        </section>
                    ))}
                </div>
                {editable && (
                    <form
                        className={s.addRoom}
                        onSubmit={(event) => {
                            event.preventDefault();
                            void change(`/stays/${stay.id}/rooms`, 'POST', {
                                name: roomName.trim() || ROOM_LABELS[roomType],
                                roomType,
                            });
                        }}
                    >
                        <h3>Add a room</h3>
                        <div className={s.formGrid}>
                            <label className={s.field}>
                                Room type
                                <select
                                    value={roomType}
                                    onChange={(event) => setRoomType(event.target.value as RoomType)}
                                >
                                    {ROOM_TYPES.map((type) => (
                                        <option key={type} value={type}>
                                            {ROOM_LABELS[type]}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className={s.field}>
                                Room name
                                <input
                                    value={roomName}
                                    onChange={(event) => setRoomName(event.target.value)}
                                    placeholder={ROOM_LABELS[roomType]}
                                    maxLength={60}
                                />
                            </label>
                        </div>
                        <button className={s.secondary} disabled={busy || rooms.length >= 10}>
                            {busy ? 'Saving...' : 'Add room'}
                        </button>
                    </form>
                )}
            </section>
          </div>
          {editing &&  (
            <Modal title={`Rename ${editing.kind}`} onClose={() => setEditing(null)}>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void change(
                        `/${editing.kind === 'room' ? 'rooms' : 'items'}/${editing.id}`,
                        'PATCH',
                        { name: editing.value },
                    );
                  }}
                >
                    <label className={s.field}>
                        Name
                        <input 
                            value={editing.value}
                            onChange={(event) => setEditing({...editing, value: event.target.value })}
                            maxLength={editing.kind === 'room' ? 60: 80}
                            required
                            autoFocus
                        />
                    </label>
                    {error && (
                        <p role="alert" className={s.error}>
                            {error}
                        </p>
                    )}
                    <div className={s.actions}>
                        <button className={s.primary} disabled={busy}>
                            Save name
                        </button>
                        <button className={s.secondary} type="button" onClick={() => setEditing(null)}>
                            Cancel
                        </button>
                    </div>
                </form>
            </Modal>
          )}
          {removing && (
            <Modal title={`Remove ${removing.name}?`} onClose={() => setRemoving(null)}>
                <p>The draft notes and photos belonging to this {removing.kind} will also be removed.</p>
                {error && (
                    <p role="alert" className={s.error}>
                        {error}
                    </p>
                )}
                <div className={s.actions}>
                    <button
                        className={s.danger}
                        disabled={busy}
                        onClick={() =>
                            void change(
                                `/${removing.kind === 'room' ? 'rooms' : 'items'}/${removing.id}`,
                                'DELETE',
                            )
                        }
                    >
                        Remove {removing.kind}
                    </button>
                    <button className={s.secondary} onClick={() => setRemoving(null)}>
                        Cancel
                    </button>
                </div>
            </Modal>
          )}
        </>
    );
}
