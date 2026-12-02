import type { Condition, InspectionKind, InspectionSnapshot } from '@rental-record/contracts';
import { CONDITION_LABELS } from '@rental-record/contracts';

export const kindLabel = (kind: InspectionKind) => (kind === 'move_in' ? 'Move-in' : 'Move-out');
export const conditionLabel = (condition: Condition) =>
    condition === null ? 'Not recorded' : CONDITION_LABELS[condition];

export function inspectionDate(value: string | null) {
    if(!value) return 'Date not set';
    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(new Date(`${value}T12:00:00Z`));
}

export function dateTime(value: string, timeZone: string, dateOnly = false) {
    return new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(dateOnly ? {} : { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }),
    }).format(new Date(value));
}

export function summarize(inspection: InspectionSnapshot) {
    const items = inspection.rooms.flatMap((room) => room.items);
    return {
        total: items.length,
        recorded: items.filter((item) => item.condition !==null).length,
        issues: items.filter((item) => item.condition === 'issue').length,
        unavailable: items.filter((item) => item.condition === 'not_checked').length,
        notApplicable: items.filter((item) => item.condition === 'not_applicable').length,
    };
}