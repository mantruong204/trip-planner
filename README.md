# Trip Planner
Mobile-first TypeScript + Vite + Leaflet trip planner, Firebase Google Auth and Firestore collaboration.

## Local
Node 22: npm install; npm test; npm run test:rules; npm run build; npm run test:browser.
Java 21 is required for the Firestore emulator.

## Dual hosting
The single relative-base Vite dist is compatible with both GitHub Pages (/trip-planner/) and Firebase Hosting (/). CI builds/tests once, then deploys the same artifact to both sites on main only. Pull requests do not deploy.
- GitHub Pages: https://mantruong204.github.io/trip-planner/
- Firebase Hosting: https://trip-planner-97c1d.web.app (after activation and successful deployment)
- Firebase alias: https://trip-planner-97c1d.firebaseapp.com

### One-time Firebase activation
1. In Firebase Console > Hosting, activate the default site if necessary.
2. Create a dedicated deployment service account in Google Cloud IAM for project trip-planner-97c1d; grant Firebase Hosting Admin, and only any additional permissions shown necessary by the Hosting CLI. Prefer short-lived workload identity federation as a future improvement; this setup uses a stored service account key. Do not grant Owner or Editor. Create a JSON key only if organization policy permits it.
3. In GitHub repository Settings > Secrets and variables > Actions, create repository secret FIREBASE_SERVICE_ACCOUNT_TRIP_PLANNER with the JSON key contents. Never paste keys into chat, issue, PR, or source files.
4. Create repository variable FIREBASE_HOSTING_ENABLED with value true. Leave unset to keep Firebase deployment disabled.
5. Check Firebase Authentication > Settings > Authorized domains includes both Firebase Hosting domains. Keep existing github.io domain.
6. Merge the CI-approved PR or run Build and deploy on main manually. Verify both deployments and login, Firestore, GPX, weather and map through the intended network.

Only Hosting is deployed by the new job; Firestore rules are not published automatically. No database migration. Browser-local data and auth sessions are separate per origin. The Firebase deployment job does not run on PRs. Revoke unused keys and rotate active keys; if key creation is prohibited, use federated identity instead.

## Reuse
Public trip data is public. Keep private credentials out of repository. Offline TXT is not offline maps or navigation. GPX assets require redistribution permission.
