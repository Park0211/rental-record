import { useSearchParams } from 'react-router-dom';
import {
  conditionComparison,
  type Condition,
  type ReportSnapshot,
  type SnapshotItem,
} from '@rental-record/contracts';
import { PhotoImage } from '../../components/PhotoImage';
import { conditionLabel, dateTime, inspectionDate, summarize } from './format';
import s from '../../styles/App.module.css';

export function ReportDocument({
  snapshot,
  sharedToken,
  onPhotoReady,
  onPhotoFailure,
}: {
  snapshot: ReportSnapshot;
  sharedToken?: string;
  onPhotoReady?: (id: string) => void;
  onPhotoFailure?: (id: string) => void;
}) {
  const [params, setParams] = useSearchParams();
  const filter = params.get('filter') ?? 'all';
  const roomFilter = params.get('room') ?? 'all';
  const baseline = snapshot.baseline?.inspection;
  const beforeItems = new Map(
    baseline?.rooms.flatMap((room) => room.items).map((item) => [item.id, item]),
  );
  const setFilter = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete(name);
    else next.set(name, value);
    setParams(next);
  };
  function matches(current: SnapshotItem, before?: SnapshotItem) {
    if (filter === 'issues') return current.condition === 'issue' || before?.condition === 'issue';
    if (filter === 'changed') return Boolean(before) && current.condition !== before?.condition;
    if (filter === 'unavailable')
      return current.condition === 'not_checked' || before?.condition === 'not_checked';
    if (filter === 'not-applicable')
      return current.condition === 'not_applicable' || before?.condition === 'not_applicable';
    if (filter === 'unrecorded') return current.condition === null || before?.condition === null;
    return true;
  }
  const visibleCount = snapshot.current.rooms
    .filter((room) => roomFilter === 'all' || room.id === roomFilter)
    .flatMap((room) => room.items)
    .filter((item) => matches(item, beforeItems.get(item.id))).length;
  return (
    <div className={s.reportDocument}>
      <div className={s.reportSummary}>
        {baseline && (
          <Summary
            title={`Move-in · Version ${snapshot.baseline?.reportVersion}`}
            inspection={baseline}
          />
        )}
        <Summary title={baseline ? 'Move-out' : 'Move-in'} inspection={snapshot.current} />
      </div>
      <div className={`${s.reportFilters} no-print`}>
        <label className={s.field}>
          Room
          <select value={roomFilter} onChange={(event) => setFilter('room', event.target.value)}>
            <option value="all">All rooms</option>
            {snapshot.current.rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          Show
          <select value={filter} onChange={(event) => setFilter('filter', event.target.value)}>
            <option value="all">All items</option>
            <option value="issues">Issues noted</option>
            {baseline && <option value="changed">Status changed</option>}
            <option value="unavailable">Unable to inspect</option>
            <option value="not-applicable">Not applicable</option>
            <option value="unrecorded">Not recorded</option>
          </select>
        </label>
        <span className={s.muted}>
          {visibleCount} matching {visibleCount === 1 ? 'item' : 'items'}
        </span>
        {(roomFilter !== 'all' || filter !== 'all') && (
          <button className={s.textButton} onClick={() => setParams({})}>
            Clear filters
          </button>
        )}
      </div>
      {visibleCount === 0 && (
        <p className={`${s.notice} no-print`}>No items match these filters.</p>
      )}
      {snapshot.current.rooms.map((room) => {
        const roomVisible =
          (roomFilter === 'all' || roomFilter === room.id) &&
          room.items.some((item) => matches(item, beforeItems.get(item.id)));
        return (
          <section
            key={room.id}
            className={`${s.reportRoom} ${!roomVisible ? s.filteredOut : ''}`}
            data-print-room
          >
            <h2>{room.name}</h2>
            {room.items.map((item) => {
              const before = beforeItems.get(item.id);
              return (
                <article
                  key={item.id}
                  className={`${s.reportItem} ${!matches(item, before) ? s.filteredOut : ''}`}
                  data-print-item
                >
                  <div className={s.reportItemHeading}>
                    <h3>{item.name}</h3>
                    {before && (
                      <span className={s.comparisonLabel}>
                        {comparisonText(before.condition, item.condition)}
                      </span>
                    )}
                  </div>
                  <div className={baseline ? s.comparisonColumns : s.singleColumn}>
                    {before && (
                      <ObservationColumn
                        item={before}
                        label="Move-in"
                        date={baseline?.inspectionDate ?? null}
                        timeZone={snapshot.stay.timeZone}
                        roomName={room.name}
                        sharedToken={sharedToken}
                        onPhotoReady={onPhotoReady}
                        onPhotoFailure={onPhotoFailure}
                      />
                    )}
                    <ObservationColumn
                      item={item}
                      label={baseline ? 'Move-out' : 'Move-in'}
                      date={snapshot.current.inspectionDate}
                      timeZone={snapshot.stay.timeZone}
                      roomName={room.name}
                      sharedToken={sharedToken}
                      onPhotoReady={onPhotoReady}
                      onPhotoFailure={onPhotoFailure}
                    />
                  </div>
                </article>
              );
            })}
          </section>
        );
      })}
      <p className={s.reportDisclaimer}>
        This report contains the user's observations. Photo times show when a file was uploaded. The
        record does not establish when a condition began or who caused it.
      </p>
    </div>
  );
}

function Summary({ title, inspection }: { title: string; inspection: ReportSnapshot['current'] }) {
  const counts = summarize(inspection);
  return (
    <section className={s.summaryCard}>
      <h2>{title}</h2>
      <p className={s.muted}>{inspectionDate(inspection.inspectionDate)}</p>
      <dl>
        <div>
          <dt>Items</dt>
          <dd>{counts.total}</dd>
        </div>
        <div>
          <dt>Issues noted</dt>
          <dd>{counts.issues}</dd>
        </div>
        <div>
          <dt>Unable to inspect</dt>
          <dd>{counts.unavailable}</dd>
        </div>
        <div>
          <dt>Not applicable</dt>
          <dd>{counts.notApplicable}</dd>
        </div>
      </dl>
    </section>
  );
}

function ObservationColumn({
  item,
  label,
  date,
  timeZone,
  roomName,
  sharedToken,
  onPhotoReady,
  onPhotoFailure,
}: {
  item: SnapshotItem;
  label: string;
  date: string | null;
  timeZone: string;
  roomName: string;
  sharedToken?: string;
  onPhotoReady?: (id: string) => void;
  onPhotoFailure?: (id: string) => void;
}) {
  return (
    <section className={s.observationColumn}>
      <p className={s.columnLabel}>
        {label} <span>{inspectionDate(date)}</span>
      </p>
      <span className={`${s.statusPill} ${s[item.condition ?? 'unrecorded']}`}>
        {conditionLabel(item.condition)}
      </span>
      <p className={item.notes ? s.observationNotes : s.muted}>
        {item.notes || 'No notes recorded.'}
      </p>
      <div className={s.reportPhotos}>
        {item.photos.map((photo) => (
          <figure key={photo.id}>
            <PhotoImage
              photoId={photo.id}
              alt={`${roomName}, ${item.name}, ${label.toLowerCase()}`}
              sharedToken={sharedToken}
              onReady={onPhotoReady}
              onFailure={onPhotoFailure}
            />
            <figcaption>Uploaded {dateTime(photo.uploadedAt, timeZone)}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

function comparisonText(before: Condition, after: Condition) {
  const result = conditionComparison(before, after);
  if (result === 'unrecorded') return 'A visit is not yet recorded';
  if (result === 'unavailable') return 'An inspection was unavailable';
  if (result === 'changed') return 'Different condition selections';
  if (result === 'review_notes') return 'Issues noted at both visits; review notes and photos';
  return before === 'not_applicable'
    ? 'Not applicable at both visits'
    : 'No issues recorded at either visit';
}
