# Firebase setup (manual, Spark)
1. Enable Google sign-in in Authentication and add authorized domain mantruong204.github.io.
2. Create default Standard Firestore database in Production mode (deny all). Choose a suitable region such as asia-southeast1 if available.
3. Publish repository firestore.rules only after emulator/security review. Do not use test mode. No service account keys in repo.
4. Sign in on deployed website. Copy your own UID shown in Review. In Firebase Console create trips/toc-tien-thi-vai-20261212 with string ownerId equal to that UID. Never grant owner role to an unverified UID.
5. Organizer signs in and clicks initialize missing sections. Members request access; organizer approves or rejects.
Current scope: live vote/comment/proposal, lock/reopen, membership. Proposal resolution, revision changes, public plan sync, author editing, audit logs, extra review items, automated security tests pending. Do not treat as production verified until rules and login tests pass.