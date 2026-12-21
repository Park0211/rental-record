# Code Reading Guide

## Follow one saved observation

Start with the path for saving one checklist item's condition and notes. It crosses every important layer without requiring the entire application to be understood at once.

| Order | File                                                      | What to inspect                                         |
| ----: | --------------------------------------------------------- | ------------------------------------------------------- |
|     1 | `packages/contracts/src/index.ts`                         | Condition values, input schema, and shared types        |
|     2 | `apps/web/src/features/inspections/ObservationEditor.tsx` | Local form state, save action, pending and error UI     |
|     3 | `apps/web/src/pages/InspectionPage.tsx`                   | Edit-version sequencing and query refresh               |
|     4 | `apps/web/src/api/client.ts`                              | Authentication header, JSON request, and error decoding |
|     5 | `apps/api/src/routes.ts`                                  | HTTP route to service call wiring                       |
|     6 | `apps/api/src/services/inspections.ts`                    | Validation, transaction, and completion rules           |
|     7 | `apps/api/src/services/rows.ts`                           | Ownership, editability, locking, and version helpers    |
|     8 | `apps/api/src/db.ts`                                      | Query adapter and transaction behavior                  |
|     9 | `db/migrations/001_initial.sql`                           | Relationships and database constraints                  |

`ObservationEditor` owns unsaved browser state. A successful request returns the new edit version and the page refreshes server data. A failed request leaves the user's text in place so the same work can be retried.

## Edit versions and report versions

`editVersion` increases whenever a mutable inspection changes. The browser submits its expected version. A stale request receives `409 Conflict`, preventing one tab from silently overwriting another.

`reportVersion` increases only when a report is completed. Completion captures current conditions, notes, and photo IDs in immutable JSON. Editing a later draft never updates earlier report rows.

Read `completeInspection` and `reopenInspection` together. Completion also receives a `requestId`; retrying the same request returns the existing report instead of creating another version.

## Follow a photo upload

File selection and upload are separate. A local preview is not proof that the server saved the photo.

`apps/api/src/services/photos.ts` performs this sequence:

1. Verify ownership, editability, limits, and upload ID.
2. Create a pending database row.
3. Decode the image and enforce byte and pixel limits.
4. Apply orientation, strip metadata, and generate two WebP copies.
5. Save both copies to private storage.
6. Recheck the record after the slow file operation.
7. Mark the upload ready or retain a retryable failure.

The service does not hold a database lock while Sharp processes and stores bytes. It checks the record again because a user may delete the photo or rental record during the upload.

`report_photos` preserves photos included in completed reports. Removing a photo from the current draft does not delete the stored file while this table references it. Cleanup logic lives in `apps/api/src/services/cleanup.ts`.

## Follow a shared report request

`apps/api/src/services/reports.ts` creates and resolves links. The database stores a token hash rather than the raw token.

A public report request verifies that the link exists, has not expired, and has not been revoked. A public photo request additionally verifies that the requested photo belongs to that exact report.

The browser hides edit controls for usability, but the API is the authorization boundary. Cross-owner requests and attempts to use a photo ID from another report are covered in `tests/api/photos-sharing.test.ts`.

## Page map

Paths below are relative to `apps/web/src`.

| File                                  | Screen responsibility                                   |
| ------------------------------------- | ------------------------------------------------------- |
| `pages/StaysPage.tsx`                 | Active/archived record list and creation                |
| `pages/StayPage.tsx`                  | Lifecycle overview, versions, move-out, archive, delete |
| `pages/SetupPage.tsx`                 | Address, room, and checklist editing                    |
| `pages/InspectionPage.tsx`            | Inspection workspace and completion review              |
| `pages/ReportsPage.tsx`               | Report list, detail, comparison, and shared report      |
| `features/reports/ReportDocument.tsx` | Printable current/baseline item rendering               |
| `features/reports/SharePanel.tsx`     | Link creation, copy, expiration, and revocation         |
| `styles/print.css`                    | Letter-size printing and screen-only controls           |

`router.tsx` connects all public and protected pages.

## Where business rules belong

- Shared types and input meaning belong in `packages/contracts`.
- Authorization and state transitions belong in API services.
- Cross-row invariants and immutability also receive database constraints.
- Routes parse transport details and delegate to services.
- Pages coordinate queries and navigation.
- Components own local interaction and presentation.

Do not enforce an important permission only by hiding a control. Do not copy the same condition rule into multiple pages when it can be shared or returned by the API.

## After changing a feature

Run the narrowest related test first, then the complete checks.

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
```

For example, adding an inspection condition requires checking the shared type, Zod input, SQL constraint, completion rule, report rendering, comparison behavior, and automated tests. A browser-only change is incomplete if the API or stored report cannot represent it.

Do not claim a device, hosted service, performance number, or recovery process was tested unless that environment was actually used and recorded.
