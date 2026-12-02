import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
    createStaySchema,
    ROOM_LABELS,
    ROOM_TYPES,
    STATE_CODES,
    TIME_ZONES,
    updateStaySchema,
    type CreateStayInput,
    type Stay,
}   from '@rental-record/contracts';
import { errorMessage } from '../api/client';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import s from '../styles/App.module.css';

export function StayForm({
    stay,
    frozen = false,
    readOnly = false,
    onSave,
}: {
    stay?: Stay;
    frozen?: boolean;
    readOnly?: boolean;
    onSave: (values: CreateStayInput) => Promise<void>;
}) {
    const fieldsLocked = frozen || readOnly;
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const defaultZone = (TIME_ZONES as readonly string[]).includes(browserZone)
        ? browserZone
        : 'America/New_York';
    const { register, handleSubmit, setError, reset, formState } = useForm<CreateStayInput>({
        defaultValues: {
            title: stay?.title ?? '',
            city: stay?.city ?? '',
            state: (stay?.state ?? 'MA') as CreateStayInput['state'],
            street: stay?.street ?? '',
            unit: stay?.unit ?? '',
            zipCode: stay?.zipCode ?? '',
            timeZone: stay?.timeZone ?? defaultZone,
            roomTypes: ['living_room', 'bedroom', 'kitchen', 'bathroom'],
        },
    });
    const [error, setFormError] = useState('');
    const [saved, setSaved] = useState(false);
    const guard = useUnsavedChanges(formState.isDirty && !formState.isSubmitting);
    const fieldError = (field: keyof CreateStayInput) =>
        formState.errors[field]?.message && (
            <span className={s.fieldError} role="alert">
                {String(formState.errors[field]?.message)}
            </span>
        );
    const submit = handleSubmit(async (values) => {
        if (readOnly) return;
        setFormError('');
        setSaved(false);
        const { roomTypes: _rooms, ...fields } = values;
        const parsed = stay ? updateStaySchema.safeParse(fields): createStaySchema.safeParse(values);
        if (!parsed.success) {
            for (const issue of parsed.error.issues)
                setError(issue.path[0] as keyof CreateStayInput, {message: issue.message });
            return;
        }
        try {
            await onSave(values);
            reset(values);
            setSaved(true);
        } catch (reason) {
            setFormError(errorMessage(reason));
        }
    });
    return (
        <form onSubmit={submit} className={s.form}>
            <label className={s.field}>
                Record name
                <input
                    {...register('title')}
                    maxLength={80}
                    placeholder="e.g. Boston Apartment"
                    readOnly={readOnly}
                    required
                   />
                   {fieldError('title')}
            </label>
            {readOnly ? (
                <p className={s.notice}>This record is archived and its details are read-only.</p>
            ) : (
                frozen && (
                    <p className={s.notice}>
                        The address and time zone are fixed because this record has a completed report. You can
                        still rename the record.
                    </p>
                )
            )}
            <div className={s.formGrid}>
                <label className={`${s.field} ${s.wideField}`}>
                    Street address <span className={s.optional}>Optional</span>
                    <input
                        {...register('street')}
                        maxLength={160}
                        autoComplete="street-address"
                        readOnly={fieldsLocked}
                    />
                    {fieldError('street')}
                </label>
                <label className={s.field}>
                    Unit <span className={s.optional}>Optional</span>
                    <input
                        {...register('unit')}
                        maxLength={30}
                        autoComplete="address-line2"
                        readOnly={fieldsLocked}
                    />
                    {fieldError('unit')}
                </label>
                <label className={s.field}>
                    City
                    <input
                        {...register('city')}
                        maxLength={80}
                        autoComplete="address-level2"
                        readOnly={fieldsLocked}
                        required
                    />
                    {fieldError('city')}
                </label>
                <label className={s.field}>
                    State
                    <select {...register('state')} disabled={fieldsLocked}>
                        {STATE_CODES.map((code) => (
                            <option key={code}>{code}</option>
                        ))}
                    </select>
                    {fieldError('state')}
                </label>
                <label className={s.field}>
                    ZIP code <span className={s.optional}>Optional</span>
                    <input
                        {...register('zipCode')}
                        placeholder="02110"
                        maxLength={10}
                        autoComplete="postal-code"
                        readOnly={fieldsLocked}
                    />
                    {fieldError('zipCode')}
                </label>
                <label className={`${s.field} ${s.wideField}`}>
                    Time zone
                    <select {...register('timeZone')} disabled={fieldsLocked}>
                        {[...new Set([...TIME_ZONES, ...(stay ? [stay.timeZone] : [])])].map((zone) => (
                            <option key={zone} value={zone}>
                                {zone.replaceAll('_', ' ')}
                            </option>
                        ))}
                    </select>
                    {fieldError('timeZone')}
                </label>
            </div>
            {!stay && (
                <fieldset className={s.roomPicker}>
                    <legend>Rooms to include</legend>
                    <p className={s.muted}>
                        Each room starts with a checklist. You can add another bedroom or change the items
                        afterward.
                    </p>
                    <div className={s.checkGrid}>
                        {ROOM_TYPES.map((type) => (
                            <label key={type} className={s.checkCard}>
                                <input type="checkbox" value={type} {...register('roomTypes')} />
                                <span>{ROOM_LABELS[type]}</span>
                            </label>
                        ))}
                    </div>
                    {fieldError('roomTypes')}
                </fieldset>
            )}
            {error && (
                <p role="alert" className={s.error}>
                    {error}
                </p>
            )}
            {!readOnly && (
                <div className={s.actions}>
                    <button className={s.primary} disabled={formState.isSubmitting}>
                        {formState.isSubmitting ? 'Saving...' : stay ? 'Save details': 'Create record'}
                    </button>
                    {saved && (
                        <span role="status" className={s.successText}>
                            Saved
                        </span>
                    )}
                </div>
            )}
            {guard}
        </form>
    );
}