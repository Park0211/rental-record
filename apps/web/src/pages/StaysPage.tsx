import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { InspectionSummary, Stay } from '@rental-record/contracts';
import { api, errorMessage } from '../api/client';
import { EmptyState, ErrorPanel, Loading } from '../components/Feedback';
import { PageHeading } from '../components/PageHeading';
import { StayForm } from '../components/StayForm';
import { dateTime } from '../features/reports/format';
import s from '../styles/App.module.css';

interface StayList {
    stays: Stay[];
    total: number;
    page: number;
    pageSize: number;
}

export function StaysPage() {
    const [params, setParams] = useSearchParams();
    const search = params.get('q') ?? '';
    const archived = params.get('archived') === 'true';
    const page = Math.max(1, Number(params.get('page') || 1));
    const [input, setInput] = useState(search);
    const [actionError, setActionError] = useState('');
    const [retrying, setRetrying] = useState('');
    const query = useQuery({
        queryKey: ['stays', search, archived, page],
        queryFn: () =>
            api<StayList>(
                `/stays?q=${encodeURIComponent(search)}&archived=${archived}&page=${page}&pageSize=20`,
            ),
    });
    const changeFilters = (next: { q?: string; archived?: boolean; page?: number }) =>
        setParams({
            q: next.q ?? search,
            archived: String(next.archived ?? archived),
            page: String(next.page ?? 1),
        });
    return (
        <>
          <PageHeading
            eyebrow="Your rental history"
            title="My records"
            description="Keep the details from each stay together."
          >
            <Link className={s.primary} to="/stays/new">
                + Create a record
            </Link>
          </PageHeading>
          <div className={s.toolbar}>
            <div className={s.tabs} role="group" aria-label="Record status">
                <button
                    className={!archived ? s.activeTab : ''}
                    aria-pressed={!archived}
                    onClick={() => changeFilters({ archived: false })}
                >
                    In progress
                </button>
                <button 
                    className={archived ? s.activeTab : ''}
                    aria-pressed={archived}
                    onClick={() => changeFilters({ archived: true })}
                >
                    Archived
                </button>
            </div>
            <form
              className={s.search}
              onSubmit={(event) => {
                event.preventDefault();
                changeFilters({ q: input });
              }}
            >
                <label className="sr-only" htmlFor="record-search">
                    Search records
                </label>
                <input
                    id="record-search"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder="Search by name or city"
                    maxLength={80}
                />
                <button className={s.secondary}>Search</button>
            </form>
          </div>
          {actionError && (
            <p role="alert" className={s.error}>
                {actionError}
            </p>
          )}
          {query.isPending ? (
            <Loading />
          ) : query.error ? (
            <ErrorPanel error={query.error} retry={() => void query.refetch()} />
          ) : query.data.stays.length === 0 ? (
            <EmptyState
                title={
                    search
                      ? 'No matching records'
                      : archived
                        ? 'No archived records'
                        : 'Start with your first place'
                }
            >
                <p>
                    {search
                      ? 'Try a different name or city.'
                      : archived
                        ? 'Completed stays can be archived from the record overview.'
                        : 'Create a record, choose your rooms, and start the move-in checklist.'}
                </p>
                {search ? (
                    <button
                      className={s.secondary}
                      onClick={() => {
                        setInput('');
                        changeFilters({ q: ''});
                      }}
                    >
                        Clear search
                    </button>
                ) : (
                    !archived && (
                        <Link className={s.primary} to="/stays/new">
                            Create a record
                        </Link>
                    )
                )}
            </EmptyState>
          ) : (
            <>
              <div className={s.recordGrid}>
                {query.data.stays.map((stay) => (
                    <article className={s.recordCard} key={stay.id}>
                        <div className={s.sectionHeader}>
                            <span className={s.recordIcon} aria-hidden="true">
                                ⌂
                            </span>
                            <span className={s.badge}>
                                {stay.deletedAt ? 'Deletion pending' : archived ? 'Archived' : 'Active'}
                            </span>
                        </div>
                        <h2>
                            {stay.deletedAt ? stay.title : <Link to={`/stays/${stay.id}`}>{stay.title}</Link>}
                        </h2>
                        {stay.deletedAt ? (
                            <>
                                <p className={s.muted}>Access is closed. File cleanup has not finished.</p>
                                <button
                                  className={s.secondary}
                                  disabled={retrying === stay.id}
                                  onClick={async () => {
                                    setRetrying(stay.id);
                                    setActionError('');
                                    try {
                                        await api(`/stays/${stay.id}`, {
                                            method: 'DELETE',
                                            body: { confirmationTitle: stay.title },
                                        });
                                        await query.refetch();
                                    } catch (reason) {
                                        setActionError(errorMessage(reason));
                                    } finally {
                                        setRetrying('');
                                    }
                                  }}
                                >
                                    {retrying === stay.id ? 'Retrying...' : 'Retry deletion'}
                                </button>
                            </>
                        ) : (
                            <>
                                <p className={s.muted}>
                                    {stay.city}, {stay.state}
                                </p>
                                <div className={s.cardBottom}>
                                    <span>Updated {dateTime(stay.updatedAt, stay.timeZone, true)}</span>
                                    <Link to={`/stays/${stay.id}`} aria-label={`Open ${stay.title}`}>
                                        Open record →
                                    </Link>
                                </div>
                            </>
                        )}
                    </article>
                ))}
              </div>
              <div className={s.pagination}>
                <span>
                    {query.data.total} {query.data.total === 1 ? 'record' : 'records'}
                </span>
                <div className={s.actions}>
                    <button
                        className={s.secondary}
                        disabled={page <= 1}
                        onClick={() => changeFilters({ page: page - 1})}
                    >
                        Previous
                    </button>
                    <span>Page {page}</span>
                    <button
                        className={s.secondary}
                        disabled={page * query.data.pageSize >= query.data.total}
                        onClick={() => changeFilters({ page: page + 1 })}
                    >
                        Next
                    </button>
                </div>
              </div>
           </>
          )}
        </>
    );
}

export function NewStayPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    return (
        <>
          <PageHeading
            title="Create a record"
            description="Start with your home and the rooms you want to record."
            back={{ to: '/stays', label: 'My records' }}
          />
          <section className={`${s.panel} ${s.narrow}`}>
            <StayForm
              onSave={async (values) => {
                const result = await api<{ stay: Stay; inspection: InspectionSummary }>('/stays', {
                    method: 'POST',
                    body: values,
                });
                await queryClient.invalidateQueries({ queryKey: ['stays'] });
                navigate(`/stays/${result.stay.id}`);
              }}
            />
          </section>
        </>
    );
}