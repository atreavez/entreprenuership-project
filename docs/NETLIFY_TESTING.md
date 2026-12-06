# Netlify frontend testing

Deploy branch checkpoint/assettrust-v87. Select web (apps/web), not api.
Base directory: repository root (leave blank).
Package directory: apps/web.
Build command: npm run build --workspace apps/web.
Publish directory: apps/web/dist.
Node: 22 (at least 22.12).
VITE_DESIGN_PREVIEW=false for real application frontend, or explicitly true only for a separate design preview build.

The public .env.example is safe to import. Actual .env files are ignored by Git.
The apps/web/netlify.toml declares the build settings and default public variables.
Never import backend JWT, database credentials or encryption keys into this frontend project.

No backend has been deployed by these files. The browser uses same-origin /api/v1 requests and requires a reviewed HTTPS reverse proxy to a separately deployed NestJS API. Maps and document services also require their own configured infrastructure. Preserve session cookies and tenant authorization. Do not configure a wildcard SPA rewrite over API paths.

The project is a development checkpoint. Full dependency-backed build, live database security and browser testing remain unverified. Use synthetic data only. Inspect Netlify logs and fix build failures without bypassing TypeScript or security gates.
