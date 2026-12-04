import { useEffect, useRef, useState } from 'react';
import {
    CONDITIONS,
    CONDITION_LABELS,
    Condition,
    LIMITS,
    observationSchema,
    type InspectionItem,
    type InspectionView,
    type Photo,
} from '@rental-record/contracts';
import { api, ApiError, errorMessage } from '../../api/client';
import { PhotoImage } from "../../components/PhotoImage";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { conditionLabel, dateTime } from "../reports/format";
import s from '../../styles/App.module.css';

export type RunInspectionChange = <T extends { editVersion: number }>(
    request: (version: number) => Promise<T>,
) => Promise<T>;
interface LocalPhoto {
    id: string;
    file: File;
    url: string;
    clientUploadId: string;
    serverId?: string;
    error: string;
}

export function ObservationEditor({
    item,
    timeZone,
    editable,
    busy,
    runChange,
    refresh,
    onDirty,
} : {
    item: InspectionItem;
    timeZone: string;
    editable: boolean;
    busy: boolean;
    runChange: RunInspectionChange;
    refresh: () => Promise<InspectionView>;
    onDirty: (id: string, dirty: boolean) => void;
}) {
    const observation = item.observation;
    const [condition, setCondition] = useState<Condition>(observation.condition);
    const [notes, setNotes] = useState(observation.notes);
    const [saved, setSaved] = useState({
        condition: observation.condition,
        notes: observation.notes,
    });
    const [status, setStatus] = useState('Saved');
    const [error, setError] = useState('');
    const [localPhotos, setLocalPhotos] = useState<LocalPhoto[]>([]);
    const photosRef = useRef<LocalPhoto[]>([]);
    const [uploading, setUploading] = useState('');
    const [retryPhoto, setRetryPhoto] = useState<Photo | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const dirty = condition !== saved.condition || notes !== saved.notes;
    const latestDiffers =
        observation.condition !== saved.condition || observation.notes !== saved.notes;
    useUnsavedChanges(dirty || localPhotos.length > 0);
    useEffect(() => {
        onDirty(item.id, dirty || localPhotos.length > 0);
        return () => onDirty(item.id, false);
    }, [dirty, localPhotos.length, item.id, onDirty]);
    useEffect(() => {
        if (!dirty) {
            setCondition(observation.condition);
            setNotes(observation.notes);
            setSaved({ condition: observation.condition, notes: observation.notes });
        }
    }, [observation.condition, observation.notes]);
    useEffect(() => {
        photosRef.current = localPhotos;
    }, [localPhotos]);
    useEffect(
        () => () => {
            for (const photo of photosRef.current) URL.revokeObjectURL(photo.url);
        },
        [],
    );

    const removeLocal = (id: string) =>
        setLocalPhotos((previous) => {
            const photo = previous.find((value) => value.id === id);
            if (photo) URL.revokeObjectURL(photo.url);
            return previous.filter((value) => value.id !== id);
        });

    async function save() {
        setError('');
        const submittedNotes = notes;
        const submittedCondition = condition;
        const parsed = observationSchema.safeParse({ condition, notes, expectedEditVersion: 1 });
        if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? 'Check this entry.')
            return;
        }
        setStatus('Saving');
        try {
            await runChange((version) =>
                api<{ editVersion: number}>(`/observations/${observation.id}`, {
                    method: 'PATCH',
                    body: { condition, notes, expectedEditVersion: version },
                }),
            );
            setNotes((current) => (current === submittedNotes ? submittedNotes.trim() : current));
            setSaved({ condition: submittedCondition, notes: submittedNotes.trim() });
            setStatus('Saved');
        } catch (reason) {
            setError(errorMessage(reason));
            setStatus('Could not save');
        }
    }

    function selectFiles(files: FileList | null) {
        setError('');
        if (!files) return;
        const selected: LocalPhoto[] = [];
        for (const file of Array.from(files)) {
            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                setError('Choose a JPEG, PNG, or WebP image.');
                continue;
            }
            if (file.size > LIMITS.photoBytes) {
                setError('Each photo must be 10 MiB or smaller.');
                continue;
            }
            const replacing = retryPhoto ? 1: 0;
            if (
                observation.photos.length +
                    localPhotos.filter((value) => !value.serverId).length +
                    selected.length -
                    replacing >=
                LIMITS.photosPerItem
            ) {
                setError('Each item can have up to 5 current photos.');
                break;
            }
            selected.push({
                id: crypto.randomUUID(),
                file,
                url: URL.createObjectURL(file),
                clientUploadId: crypto.randomUUID(),
                serverId: retryPhoto?.id,
                error: '',
            });
            if (retryPhoto) break;
        }
        setLocalPhotos((previous) => [...previous, ...selected]);
        setRetryPhoto(null);
        if (fileInput.current) fileInput.current.value = '';
    }

    async function upload(photo: LocalPhoto) {
        setUploading(photo.id);
        setError('');
        let submittedUploadId = photo.clientUploadId;
        try {
            let clientUploadId = photo.clientUploadId;
            let currentServerPhoto: Photo | undefined;
            if (photo.error || photo.serverId) {
                const current = await refresh();
                currentServerPhoto = current.rooms
                    .flatMap((room) => room.items)
                    .find((value) => value.id === item.id)
                    ?.observation.photos.find(
                        (value) => value.id === photo.serverId || value.clientUploadId === photo.clientUploadId,
                    );
            }
            if (
                currentServerPhoto?.status === 'ready' &&
                currentServerPhoto.clientUploadId === photo.clientUploadId
            ) {
                removeLocal(photo.id) ;
                return;
            }
            if (currentServerPhoto) {
                await runChange((version) =>
                    api<{ editVersion: number }>(`/photos/${currentServerPhoto.id}`, {
                        method: 'DELETE',
                        body: { expectedEditVersion: version },
                    }),
                );
                clientUploadId = crypto.randomUUID();
                submittedUploadId = clientUploadId;
                setLocalPhotos((previous) =>
                    previous.map((value) =>
                        value.id === photo.id ? {...value, clientUploadId, serverId: undefined } : value,
                    ),
                );
            }
            const result = await runChange((version) => {
                const data = new FormData();
                data.set('file', photo.file);
                data.set('clientUploadId', clientUploadId);
                data.set('expectedEditVersion', String(version));
                return api<{ photo: Photo; editVersion: number }>(
                    `/observations/${observation.id}/photos`,
                    { method: 'POST', body: data },
                );
            });
            if (result.photo.status === 'ready') removeLocal(photo.id);
            else
                setLocalPhotos((previous) =>
                    previous.map((value) =>
                        value.id === photo.id
                          ? {
                            ...value,
                            clientUploadId,
                            serverId: result.photo.id,
                            error:
                                result.photo.lastError ??
                                'This upload has not finished. Check its status or retry.',
                          }
                        : value,
                    ),
            );
        } catch (reason) {
            let serverPhoto: Photo | undefined;
            if (!(reason instanceof ApiError && reason.status === 401)) {
                try {
                    const current = await refresh();
                    serverPhoto = current.rooms
                      .flatMap((room) => room.items)
                      .find((value) => value.id === item.id)
                      ?.observation.photos.find((value) => value.clientUploadId === submittedUploadId);
                } catch {
                    /* Keep the selected file until the connection returns. */
                }
            }
            if (serverPhoto?.status === 'ready') removeLocal(photo.id);
            else
                setLocalPhotos((previous) =>
                    previous.map((value) =>
                        value.id === photo.id
                            ?{
                                ...value,
                                serverId: serverPhoto?.id ?? value.serverId,
                                error: errorMessage(reason),
                            }
                        : value,
                    ),
                );
        } finally {
            setUploading('');
        }
    }

    async function removePhoto(photoId: string) {
        setError('');
        try {
            await runChange((version) =>
                api<{ editVersion: number }>(`/photos/${photoId}`, {
                    method: 'DELETE',
                    body: { expectedEditVersion: version },
                }),    
            );
        } catch (reason) {
            setError(errorMessage(reason));
        }
    }

    return (
        <article id={`item-${item.id}`} className={s.observationCard}>
            <div className={s.sectionHeader}>
                <h3>{item.name}</h3>
                <span className={`${s.statusPill} ${s[condition ?? 'unrecorded']}`}>
                    {conditionLabel(observation.condition)}
                </span>
            </div>
            <fieldset className={s.conditionPicker} disabled={!editable}>
                <legend>Condition</legend>
                <div className={s.conditionOptions}>
                    {CONDITIONS.map((value) => (
                        <label key={value} className={condition === value ? s.selectedCondition : ''}>
                            <input
                                type="radio"
                                name={`condition-${item.id}`}
                                value={value}
                                checked={condition === value}
                                onChange={() => {
                                    setCondition(value);
                                    setStatus('Unsaved changes');
                                }}
                            />
                            <span>{CONDITION_LABELS[value]}</span>
                        </label>
                    ))}
                </div>
                {condition !== null && editable && (
                    <button
                        type="button"
                        className={s.textButton}
                        onClick={() => {
                            setCondition(null);
                            setStatus('Unsaved changes');
                        }}
                    >
                        Clear selection
                    </button>
                )}
            </fieldset>
            <label className={s.field}>
                Notes{' '}
                {condition === null || condition === 'no_issue' ? (
                    <span className={s.optional}>Optional</span>
                ) : (
                    <span className={s.required}>Required</span>
                )}
                <textarea
                    value={notes}
                    onChange={(event) => {
                        setNotes(event.target.value);
                        setStatus('Unsaved changes');
                    }}
                    maxLength={LIMITS.notes}
                    rows={3}
                    readOnly={!editable}
                    placeholder={
                        condition === 'not_checked'
                            ? 'Explain why you could not inspect this item.'
                            : condition === 'not_applicable'
                                ? 'Explain why this item does not apply.'
                                : 'Describe the location and what you observed.'   
                    }
                />
                <span className={s.characterCount}>
                    {notes.length} / {LIMITS.notes}
                </span>
            </label>
            {latestDiffers && dirty && (
                <div className={s.notice}>
                    <strong>The saved entry changed elsewhere.</strong>
                    <p>Latest condition: {conditionLabel(observation.condition)}</p>
                    <p>{observation.notes || 'No saved notes.'}</p>
                    <div className={s.actions}>
                        <button
                            className={s.secondary}
                            onClick={() => {
                                setCondition(observation.condition);
                                setNotes(observation.notes);
                                setSaved({ condition: observation.condition, notes: observation.notes });
                                setError('');
                            }}
                        >
                            Use latest entry
                        </button>
                        <button
                            className={s.secondary}
                            onClick={() => {
                                setSaved({ condition: observation.condition, notes: observation.notes })
                                setError('');
                            }}
                        >
                            Keep my entry to save
                        </button>
                    </div>
                </div>
            )}
            {error && (
                <p className={s.error} role="alert">
                    {error}
                </p>
            )}
            {editable && (
                <div className={s.saveRow}>
                    <button
                        className={s.primary}
                        disabled={!dirty || busy || Boolean(uploading) || latestDiffers}
                        onClick={() => void save()}
                    >
                        {status === 'Saving' ? 'Saving…' : 'Save entry'}
                    </button>
                    <span role="status" className={dirty ? s.unsaved : s.muted}>
                        {dirty && status !== 'Could not save' ? 'Unsaved changes' : status}
                    </span>
                </div>
            )}
            <div className={s.photoSection}>
                <div className={s.sectionHeader}>
                    <h4>
                        Photos <span className={s.muted}>({observation.photos.length}/5)</span>
                    </h4>
                    {editable && (
                        <button
                            className={s.secondary}
                            disabled={busy || Boolean(uploading)}
                            onClick={() => {
                                setRetryPhoto(null);
                                fileInput.current?.click();
                            }}
                        >
                            + Choose photos
                        </button>
                    )}
                </div>
                <input
                    ref={fileInput}
                    className="sr-only"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple={!retryPhoto}
                    aria-label={`Choose photos for ${item.name}`}
                    onChange={(event) => selectFiles(event.target.files)}
                />
                {editable && (
                    <p className={s.smallNote}>
                        JPEG, PNG, or WebP, up to 10 MiB each. Saved copies are resized and metadata is removed.
                        Keep your originals.
                    </p>
                )}
                <div className={s.photoGrid}>
                    {observation.photos
                        .filter((photo) => !localPhotos.some((local) => local.serverId === photo.id))
                        .map((photo) => (
                            <figure key={photo.id} className={s.photoTile}>
                                {photo.status === 'ready' ? (
                                    <PhotoImage photoId={photo.id} alt={`${item.name} condition photo`} />
                                ) : (
                                    <div className={s.photoPlaceholder}>
                                        {photo.status === 'pending' ? 'Upload processing' : 'Upload failed'}
                                    </div>
                                )}
                                <figcaption>
                                    {photo.status === 'ready'
                                        ? `Uploaded ${dateTime(photo.uploadedAt, timeZone, true)}`
                                        : (photo.lastError ?? 'This upload has not finished.')}
                                </figcaption>
                                {editable && (
                                    <div className={s.actions}>
                                        {photo.status === 'failed' && (
                                            <button
                                                className={s.textButton}
                                                disabled={busy || Boolean(uploading)}
                                                onClick={() => {
                                                    setRetryPhoto(photo);
                                                    fileInput.current?.click();
                                                }}
                                            >
                                                Retry
                                            </button>
                                        )}
                                        <button
                                            className={s.dangerLink}
                                            disabled={busy || Boolean(uploading)}
                                            onClick={() => void removePhoto(photo.id)}
                                        >
                                            Remove
                                        </button>
                                    </div>
                                )}
                            </figure>
                        ))}
                     {localPhotos.map((photo) => (
                        <figure key={photo.id} className={s.photoTile}>
                            <img src={photo.url} alt={`Selected ${item.name} photo, not saved`} />
                            <figcaption>
                                {photo.file.name}
                                <span className={s.muted}>
                                    {uploading === photo.id
                                        ?'Uploading…'
                                        : photo.error
                                            ? 'Not saved'
                                            : 'Selected, not uploaded'}
                                </span>
                            </figcaption>
                            {photo.error && (
                                <p className={s.photoFailure} role="alert">
                                    {photo.error}
                                </p>
                            )}
                            <div className={s.actions}>
                                <button
                                    className={s.textButton}
                                    disabled={busy || Boolean(uploading)}
                                    onClick={() => void upload(photo)}
                                >
                                    {photo.error || photo.serverId ? 'Retry upload' : 'Upload'}
                                </button>
                                <button
                                    className={s.dangerLink}
                                    disabled={busy || Boolean(uploading)}
                                    onClick={async () => {
                                        try {
                                            let serverId = photo.serverId;
                                            if (photo.error && !serverId) {
                                                const current = await refresh();
                                                serverId = current.rooms
                                                    .flatMap((room) => room.items)
                                                    .find((value) => value.id === item.id)
                                                    ?.observation.photos.find(
                                                        (value) => value.clientUploadId === photo.clientUploadId,
                                                    )?.id;
                                            }
                                            if (serverId)
                                                await runChange((version) =>
                                                    api<{ editVersion: number }>(`/photos/${serverId}`, {
                                                        method: 'DELETE',
                                                        body: { expectedEditVersion: version },
                                                    }),
                                            );
                                         removeLocal(photo.id);
                                        } catch (reason) {
                                            setError(errorMessage(reason));
                                        }
                                    }}
                                >
                                    Remove
                                </button>    
                            </div>
                        </figure>
                     ))}
                </div>
                {editable && observation.photos.length > 0 && (
                    <p className={s.smallNote}>
                        Removing a photo here keeps it in any report that already includes it.
                    </p>
                )}
            </div>
        </article>
    );
}