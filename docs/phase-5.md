# Phase 5 — approved requirements
- One organizer; Google login; approval and revocation unchanged.
- Phase 5.1: member directory (Google name/avatar), self-leave with immutable group event, reapplication, exclude inactive members from vote tallies. Old members retain membership and sync profile on sign-in.
- Next: one ballot per section across current plan and proposals; no neutral; no vote deletion; immutable organizer-visible change log; proposal edit versions and optional reason; comment UI retired without deletion.
- Proposal content edits invalidate previous support, reason-only edits preserve it. Accepted plan changes invalidate prior revision votes. Organizer remains final decision maker.
- Deployment: rules changes must be published in Firebase console before merging this PR. Old clients remain compatible. Production end-to-end authentication is not verified by emulator.
- Current phase retains prior vote options and comments until subsequent migration. Directory and departure records are visible to active group members only. Google profile photo URLs are loaded from Google with no referrer; fallback initials if unavailable.

## Phase 5.4 — consolidated logs
Group feed aggregates existing immutable departure records and proposal creation/resolution timestamps. Organizer-only vote feed aggregates existing immutable vote events with revision and option version, filterable by section. Proposal edits remain visible in individual proposal history. No new Firestore rules or migration. Joining, revocation, withdrawal and lock/unlock timestamps were not previously stored; the feed does not fabricate those events. The UI shows up to 100 recent entries; per-source vote/departure query limit is 100. Older profile names are resolved from current profile records, not historical snapshots. Production multi-account validation remains required.

## Phase 5.5
Integrated consensus bar, voter list, active proposals first, collapsed new-proposal form, collapsible account dashboard sections, localized decision controls and mobile sizing. No rules change. Existing data retained. Production authenticated UI still needs manual multi-account verification.

## Phase 5.6 — release candidate verification
Automated regression tests exercise the actual tally function used by the UI (old revision/version, inactive members, withdrawal, legacy neutral, one ballot per user), and a Firestore emulator multi-account flow (atomic new proposal plus ballot plus audit, unauthorized writes, privacy, lock, withdrawal). This is not a live Google sign-in test. No production rules change.

### Production acceptance checklist (manual, two consenting Google accounts)
1. Guest opens public site; itinerary, GPX and checklist work; no private feedback.
2. Second account signs in, requests membership; organizer approves; both see directory and Google profile.
3. Member agrees, creates proposal, switches to another option; organizer sees audit, member does not.
4. Member edits reason only, then content; verify preserved then invalidated support. Re-vote, accept, check public itinerary and reset revision.
5. Lock activity; verify vote and edit disabled. Reopen. Member leaves; verify event and excluded votes; reapply if needed.
6. Check mobile layout and reload. Use a test activity or obtain group consent before changing the actual trip; restore plan by approved proposal if needed. Do not delete production data.

Known limitations: old activity events without timestamps cannot be recovered; activity feed does not record every organizer action. Current membership reactivation may restore previously valid votes. Google authentication and real-device layout remain unverified until manual acceptance. This is a release candidate, not v1.0 certification.

## Phase 5.7 — finish remaining requirements
New atomic immutable membership events for approvals and revocations; status events for review lock/reopen; withdrawal timestamps. Membership is soft-revoked rather than deleted. Rejoining records joinedAt and the UI excludes older ballots; legacy members without joinedAt retain historical ballots. Edit history is private to organizer and proposal author. Existing event data remains; missing historical events are not reconstructed. Bulk review actions now use sequential per-section transactions to avoid rules access limits; a partial failure can leave some sections changed, so retry remaining sections. New rules must be published before deploy; old clients cannot approve/revoke/lock/withdraw after rules switch. Manual UAT deferred per user request.

## Decision overview (v0.5.7)
Member/organizer overview reuses existing section, membership, proposal and ballot subscriptions. Shows locked count, personal participation, per-activity vote totals and filters for outstanding decisions. No automatic acceptance and no new permissions. No manual UAT yet. This is an additional usability feature selected during autonomous development.

## Proposal comparison (v0.5.8)
Compare one current-revision pending proposal against the current plan, with changed fields and live valid vote counts. Read-only comparison uses existing member permissions and subscriptions. No new rules. Manual UAT deferred.

## Trip day mode and offline text (v0.5.9)
Public compact day view, live accepted plan fields, verification labels based on server snapshots, downloadable UTF-8 text snapshot including checklist, places, dated weather and safety. Text file is usable offline after download; website itself, maps and GPS navigation are not offline-enabled. No private data exported, no rules changes. Manual UAT deferred.

## Multi-trip catalog (v0.6.0)
Public catalog at ?view=trips with active/archive filters; direct ?trip=ID links and default original trip remain compatible. Catalog and manifests are repository-managed, not editable in production UI. To add a trip, add public/trips/<id>/manifest.json and catalog entry, include only authorized assets, run CI, deploy; initialize Firestore trips/<id> ownerId and review sections for collaboration. Archive is a catalog label only, does not lock or delete data. Existing Tóc Tiên trip remains ACTIVE. No rules change. Manual UAT deferred.

## Online trip drafts (v0.6.1)
Public Firestore onlineTrips metadata, creator restricted to owner of original trip (no unrestricted public account creation), atomic owner record, catalog merges static and online records, owner can edit metadata and archive/restore online trips. Online trip metadata includes public owner UID; never put sensitive details in descriptions. Online catalog currently reads up to 100 online trips. New trips do not yet have itinerary/GPX/collaboration UI; original static trips unchanged. Requires rules publish after CI, before merge. Manual UAT deferred.

## Itinerary Builder (v0.6.2)
Online trip activity collection with public reads and owner-only edits while active. Add, edit, delete, reorder by adjacent position swap, time/place/detail and reviewable flag. UI limit 100; concurrent additions from different tabs can share position and require later repair. Activity edits/deletes blocked once a corresponding review section exists to protect future collaboration history. No collaboration wiring yet. Static trip unchanged. Requires rules publish after CI; manual UAT deferred.

## Online collaboration (v0.6.3)
Reuses existing review module with online activity definitions and public accepted-plan cards. Organizer initializes missing review sections using existing dashboard action. Base activity content immutable after initialization, position still editable. Archive blocks section and proposal decisions; existing membership operations remain allowed by rules and lifecycle hardening is deferred. Archived UI hides collaboration. Activity changes remount review listeners and can discard in-progress feedback drafts. No real-account UAT yet; publish rules after CI before merge.

## Online resources (v0.6.4)
Public resource documents for places, checklist templates, reference links and GPX source links. Only organizer edits active trips. Personal checklist state and imported GPX stay on the device, keyed by trip. GPX uses existing parser and IndexedDB, Leaflet online tiles; shared GPX links are opened manually, no cloud file hosting. UI reads at most 100 resource documents per trip. HTTPS links are validated in UI and rules; external destinations are not verified. No changes to static trip. Requires rules publish after CI; manual UAT deferred.

## Trip lifecycle (v0.6.5)
Online trips use PLANNING → REVIEW → FINALIZED → IN_PROGRESS → COMPLETED → ARCHIVED; legacy ACTIVE supported and archive restore returns ACTIVE. Organizer can return REVIEW to PLANNING or FINALIZED to REVIEW. Archive allowed from planning/review/finalized/completed. Finalized is organizer declaration, not server proof every review is locked. Planning permits base edits, review permits decisions, resources writable during planning/review, other states freeze edits. Membership join/approval frozen after review; revoke and self-leave retained for access control. Collaboration panel hidden outside review/legacy ACTIVE, including membership and history UI; lifecycle follow-up should expose read-only history and access controls. Static trips unchanged. Rules publish required after CI. Manual UAT deferred.

## Stabilization RC1
Online trip day mode and public TXT export including resources, verified snapshot labels; collaboration read-only outside review, membership join in planning/review, revoke/self-leave remain available. Finalization UI checks verified activity list and locked review sections; this is a client-side guard only, not a transactional server invariant. Existing rules unchanged. Direct API calls or concurrent edits can bypass finalization UI; do not describe state as guaranteed lock proof. No real account UAT. Static trip unchanged. Release candidate, not final release.

## RC2 workspace redesign
Shared app bar with Google account menu, horizontal responsive tabs, one visible workspace panel, hash deep links and keyboard navigation, owner-only builder/settings destinations. Legacy and online trip layouts share the shell. Existing collaboration remains inline; group management in separate tab. Day mode restricts available destinations rather than expanding all panels. Map invalidates size on tab activation. Catalog uses global account bar. Sources: NN/g Tabs Used Right and Material Design layout/navigation guidance. No rule changes. Authenticated and online trip visual UAT still outstanding.

## RC3 component design system
Shared design tokens, semantic action variants, consistent controls, forms and surfaces. Legacy CSS retained for feature-specific layout. Public browser regression added; authenticated visual UAT remains deferred. No rules changes.

## RC4 UX refinement
Group workspace secondary tabs preserve existing authenticated listeners and actions; resource categories switch independently with a shared organizer form. Sticky account/navigation, refined responsive layout, destructive actions styled explicitly. Playwright covers 320, 390, 768 and 1280 px; screenshot captured as test output, not manually reviewed. No security rules changes. Authenticated production UAT and visual sign-off outstanding; server finalization invariant remains separate.

## RC5 review feedback batch
Default map tab, sourced proposed shuttle, location cards and marker interaction, dynamic hourly Open-Meteo forecast for bundled trip with cache, documents last, offline export in itinerary, legacy day hash redirect. Unverified restaurants remain search links rather than invented pins. Parking markers are GPX endpoints, not confirmed parking sites. Shuttle times are estimates; no road routing line or verified ETA. Online trip weather requires a future explicit geographic coordinate; do not use placeholder [0,0]. Existing review revisions retained; revision 1 uses updated manifest baseline. No rules changes. Manual UAT pending.

## RC6 review round 3
Weather charts share hourly data; category filters and offset overlapping markers; Google Maps explicit coordinates or manual pin; authenticated location suggestions with pending member-only data and atomic organizer approval into public collection without author ID. Legacy bundled trip UI only, rules reusable for online trips. Short URLs not resolved automatically. Unverified restaurant coordinates remain unpinned. Approved places immutable in this release. Rules must be published before merge. Real-account UAT pending.

## RC8 Phase 7 incremental platform batch
Online trip location workspace and configurable weather/map geography (reload to apply); official cloud places organizer CRUD; shared GPX up to 200 KB per file via Firestore, 20 visible tracks, public data, no Storage billing, no server XML validation, large files remain local/link. Rules check both pre/post online lifecycle state for writes. Full server finalization proof, static trip lifecycle/editor migration, legacy manifest place overrides, short link resolution, large GPX storage and dependency/bundle cleanup are deferred. Real account UAT pending. Publish rules after CI before merge.
