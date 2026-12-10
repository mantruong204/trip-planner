# Phase 5 — approved requirements
- One organizer; Google login; approval and revocation unchanged.
- Phase 5.1: member directory (Google name/avatar), self-leave with immutable group event, reapplication, exclude inactive members from vote tallies. Old members retain membership and sync profile on sign-in.
- Next: one ballot per section across current plan and proposals; no neutral; no vote deletion; immutable organizer-visible change log; proposal edit versions and optional reason; comment UI retired without deletion.
- Proposal content edits invalidate previous support, reason-only edits preserve it. Accepted plan changes invalidate prior revision votes. Organizer remains final decision maker.
- Deployment: rules changes must be published in Firebase console before merging this PR. Old clients remain compatible. Production end-to-end authentication is not verified by emulator.
- Current phase retains prior vote options and comments until subsequent migration. Directory and departure records are visible to active group members only. Google profile photo URLs are loaded from Google with no referrer; fallback initials if unavailable.
