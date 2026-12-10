# Trip Planner — Phase 0/1 prototype
Mobile-first TypeScript + Vite + Leaflet public trip viewer. No Firebase configured. No real review submissions. GPX source files not provided; import local files or add licensed GPX files to public/trips/<id>/ and list relative paths in manifest.json. Map center is approximate and not a trailhead. Do not rely on this site for offline navigation.

## Run
Node 22: npm install; npm test; npm run dev; npm run build.

## Deploy
In repository Settings > Pages select GitHub Actions. Workflow builds and deploys main; pull requests only build/test. No secrets required. Commit a generated package-lock.json and switch workflow to npm ci for reproducible builds.

## Reuse
Copy manifest folder to a new slug, modify data, then open ?trip=<slug>. Public data is visible to anyone. Keep personal data and credentials out of repository.

## Next
Verify GPX rights and coordinates, update forecast and logistics, configure Firebase Google sign-in + per-trip membership, implement secure review transactions and emulator tests. No fake votes.