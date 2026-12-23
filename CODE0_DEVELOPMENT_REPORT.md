# Code0 Development Report

**Project:** Employee Leave & Reimbursement Management System  
**Audit date:** 2026-12-23  
**Scope:** Existing MERN application audit, Manager role implementation, backend and frontend fixes, automated checks, and GitHub submission preparation.

## Project overview

The application manages employee leave and reimbursement requests. It uses a React/Vite frontend, an Express REST API, Mongoose models, MongoDB, and JWT authentication. There are three roles: Admin, Manager, and Employee. A Manager is assigned to employees and reviews their requests before Admin final review. Existing Admin-first review remains supported for legacy requests without an assigned Manager.

## Initial project status and architecture

At the start of the role work, Admin and Employee functionality existed; the Manager role was missing or incomplete. The existing architecture was retained:

- `frontend/src/` contains React routes, role pages, layouts, auth context, Axios service, and reusable components.
- `backend/server.js` mounts Express route groups and connects to MongoDB through Mongoose.
- `backend/routes/` delegates to controllers; `backend/middleware/` applies JWT protection, role checks, ID validation, and upload filtering.
- `backend/models/` defines User, Leave, LeaveBalance, and Reimbursement documents.

`User.managerId` is a self-reference to a manager User. Leave and reimbursement records reference an employee and carry the assigned manager ID and reviewer history. Leave balances are stored per employee and year, with a unique employee/year index.

## Improvements implemented

### Manager role and workflow

- Added Manager dashboard/team endpoints and Manager React pages/layout/routes.
- Added Admin manager account management and employee-manager assignment.
- Added request manager assignment and manager-review metadata/statuses to leave and reimbursement workflows.
- Scoped Manager request listing, detail, review, and receipt access to the currently assigned team.
- Added manager approval to advance a request to Admin review, and rejection with remarks.
- Preserved Admin access for legacy requests that use direct Admin review.

### Database and backend

- Expanded User role validation and optional `managerId` relationship.
- Added manager-stage and approval-history fields to Leave and Reimbursement while retaining employee references and existing Admin review fields.
- Kept LeaveBalance unique per employee/year and improved UTC business-day and half-day handling.
- Added shared approval transition, manager-scope, pagination, query escaping, and controller error helpers.
- Required runtime MongoDB and JWT configuration; configured CORS from environment and startup waits for database connection.
- Added validation around authentication inputs, upload MIME/extension matches, request status changes, and bounded list pagination.
- Removed public static receipt serving; receipts are served through authorized controller routes.
- Reworked the optional seed to create missing data without deleting existing records and to use environment-provided credentials.

### Frontend

- Added role-specific Manager navigation and protected dashboard/team/request/profile routes.
- Centralized role dashboard paths and session storage handling, including invalid cached-user handling and logout cleanup.
- Kept API addressing configurable with a local Vite `/api` proxy and optional `VITE_API_URL`.
- Added authenticated receipt download behavior and removed visible demo login credentials.

### Bug fixes and refactoring

- Prevented registration role escalation by accepting only Employee registration publicly.
- Improved login/profile input validation and API error responses.
- Fixed leave business-day date handling and multipart boolean interpretation; rejected unsupported cross-year leave periods.
- Made leave balance adjustments follow review outcomes: pending days are reserved, released on rejection/cancellation, and moved to used on final approval.
- Prevented managers from reviewing requests outside their assigned team and guarded review transitions by role and current status.
- Added upload constraints and made receipt file access authorization-aware.
- Added API limits and consistent server error handling; health response reports MongoDB connection state.

## Testing strategy and actual results

Automated backend tests use Node's built-in test runner and issue HTTP requests to an in-process Express app. Mongoose model methods are stubbed in these tests. Frontend tests cover role-to-dashboard routing and session storage. A Vite production build checks frontend compilation.

| Check | Actual result | Scope and limit |
| --- | --- | --- |
| `cd backend && npm.cmd test` | **14 passed, 0 failed** | Auth for all three roles, invalid login, registration role prevention, role authorization, Manager team scoping, leave review/balance transitions, reimbursement review and receipt access, upload validation, SPA fallback exclusions, and Render CORS origin. Mongoose is mocked. |
| `cd frontend && npm.cmd test` | **3 passed, 0 failed** | Role route selection, storage/logout, corrupted cached-user cleanup. |
| `cd frontend && npm.cmd run build` | **Passed**; 144 modules built | Vite production build. Browserslist warned that local `caniuse-lite` data is 10 months old. |
| `npm.cmd run lint` (backend and frontend) | **Unavailable** | Both packages report a missing `lint` script; ESLint is not declared in the frontend package. |
| MongoDB persistence | **Partially verified** | Admin and Manager user records were seeded and both authenticated through the live API. Leave/reimbursement persistence was not verified against MongoDB. |
| Browser-based end-to-end workflows | **Not run** | No live MongoDB-backed app was available. |

The first backend test attempt was blocked by sandbox loopback restrictions. The suite was rerun with loopback access and passed all 14 tests. A deployment-path regression was found when the first SPA fallback returned the app shell for `/uploads/...`; the fallback now excludes `/api` and `/uploads`, and the regression test passes. The deployed browser then exposed a CORS configuration issue: asset requests carrying the Render origin received `Origin is not allowed by CORS`. The server now adds Render's `RENDER_EXTERNAL_URL` to its allowed origins, with a passing regression test. The first frontend build attempt was blocked by sandbox filesystem access; it was rerun with workspace access and passed.

These results verify the tests and build commands shown, Admin/Manager user persistence and login, and the deployed-shape SPA route handling locally. They do not establish leave/reimbursement persistence or full browser behavior. No deployment or publishing was performed.

## Code0 usage and development activity log

The following five activities record work performed with Code0. “Independent verification” is stated narrowly: the commands below were executed against the workspace during this Code0 session. No separate project-owner verification was recorded, so this report does not attribute these checks to the owner or claim manual validation beyond them.

### Activity 1: Existing Project Understanding and Codebase Audit

- **Problem identified:** The existing project needed an incremental Manager role and had legacy Admin/Employee behavior that had to remain compatible.
- **How Code0 was used:** Inspected frontend and backend structure, auth middleware/context, routes, controllers, Mongoose models, environment setup, and available scripts before changes.
- **Changes informed by the audit:** Kept the existing MERN stack and route/controller/model structure; introduced a Manager relationship and staged review while retaining legacy Admin review states.
- **Verification recorded:** Source code and route definitions were inspected. No separate owner-run audit or manual runtime verification is recorded.
- **Outcome:** The existing architecture and compatibility constraints informed subsequent changes; the app was not rebuilt from scratch.

### Activity 2: Manager Role Implementation

- **Problem identified:** Manager accounts, dashboards, assigned-team views, and scoped approval paths were missing or incomplete.
- **How Code0 was used:** Followed the existing JWT/role middleware and React role-route patterns to extend backend and frontend role handling.
- **Changes made:** Added Manager routes/controller, Manager layout and pages, Admin manager management and assignment, and manager-scoped request review flows.
- **Verification recorded:** Backend tests cover each role's login token, blocking Employee access to Manager/Admin APIs, blocking Manager access to Admin APIs, team scope, and staged review transitions. Frontend tests check role dashboard selection. These automated checks ran in this session; no separate owner-run test is recorded.
- **Outcome:** Manager functionality is represented in both API and UI while Admin and Employee routes remain in the project.

### Activity 3: Backend API and Database Integration

- **Problem identified:** Manager relationships and approval stages needed to be represented consistently across API authorization and persisted document shapes.
- **How Code0 was used:** Extended Mongoose schemas, route authorization, controller transitions, validation, upload handling, database startup configuration, and the non-destructive seed.
- **Changes made:** Added manager references and approval history to request models, employee manager reference, per-year leave balance behavior, shared transition helpers, protected receipt delivery, and environment-backed database/JWT configuration.
- **Verification recorded:** HTTP workflow tests exercised mocked model interactions, including leave/reimbursement review and authorization. A local MongoDB port check failed, so real persistence was not independently established.
- **Outcome:** API and model workflows are aligned in code and covered by mocked workflow tests; database durability remains unverified.

### Activity 4: Bug Fixing and Code Refactoring

- **Problems identified:** Role escalation risk in registration, request scope risks, malformed input handling, leave date/boolean calculations, review transitions, public receipt access, and inconsistent errors/configuration.
- **How Code0 was used:** Applied validation and shared helpers, tightened controller checks, updated date and balance logic, and removed public static upload serving.
- **Changes made:** Public registration is Employee-only; review transitions are role/status constrained; Managers are checked against current employee assignment; uploads verify MIME and extension; errors and pagination are bounded; UTC business-day and multipart boolean handling were fixed.
- **Verification recorded:** Automated tests cover registration role prevention, role boundaries, manager team scope, leave balance outcomes, invalid transitions, upload mismatch, and authorized receipt access. No separate manual security audit is recorded.
- **Outcome:** Confirmed behaviors above have automated coverage; remaining security posture has not been independently penetration-tested.

### Activity 5: Testing and Final Quality Improvements

- **Problem identified:** The application needed documented, repeatable checks and repository cleanup for submission.
- **How Code0 was used:** Ran test/build commands, investigated initial sandbox failures, reran backend tests and frontend build with required local access, inspected ignore rules and tracked paths, and updated documentation.
- **Changes made:** Added/retained Node test scripts and coverage; replaced the obsolete README; created this report; staged removal of the tracked env file, dependency tree, and receipt from Git's index while preserving local files.
- **Verification recorded:** Backend 13/13, frontend 3/3, and production build passed. Both lint commands were attempted and unavailable. Git index inspection after removal reported zero tracked `.env` files, zero tracked backend `node_modules` entries, and zero tracked receipt uploads. No separate owner-run verification is recorded.
- **Outcome:** Automated checks and documentation are prepared, and unwanted paths are staged for removal. MongoDB integration, a configured lint setup, commit, and remote history cleanup remain outstanding.

## Challenges encountered

- Sandbox restrictions initially prevented in-process HTTP tests and Vite/esbuild workspace access; reruns with required access succeeded.
- MongoDB was not running locally, preventing persistence checks.
- There is no lint script or lint dependency setup.
- Environment and dependency paths had already been committed/tracked, so ignore rules alone were insufficient. They were removed from the local Git index, but historical commits remain unchanged.
- The configured web tool could not inspect the GitHub page. Remote visibility and history were not independently confirmed.

## GitHub readiness and final status

The repository remote is configured as `origin` at `https://github.com/Lakshya3704/Emp_Leave_Mangament_System.git`. Existing history was not rewritten; no branch was deleted, no force-push occurred, and no commit or push was made.

The root `.gitignore` excludes `.env` and `.env.*` except `.env.example`, `node_modules`, build output, logs, and backend uploads. `backend/.env.example` and `frontend/.env.example` are present and use placeholders/config examples. The README contains setup, architecture/database/workflow diagrams, role features, API overview, test commands, limitations, and six owner-provided UI screenshots under `docs/screenshots/`. Duplicate captures were omitted, and pages showing employee contact details were not added to the public README.

The final Render preparation adds changes to `README.md`, `CODE0_DEVELOPMENT_REPORT.md`, `backend/server.js`, and `backend/tests/workflows.test.js`, and adds `.node-version` and `render.yaml`. No commit, push, or Render deploy has been performed.

Suggested commit message: `deploy: prepare MERN app for Render`

Before submission, review and commit the documentation and screenshot files. Rotate any real credential that was committed previously; current-tree removal does not erase Git history. Run the app against a disposable MongoDB database and add/run linting if required by the assignment. The screenshots in the README were supplied by the project owner; they were not captured during this QA run.

## Render deployment preparation

Render deployment preparation adds a root Blueprint and pins Node.js to 22.20.0. The Blueprint defines one free Node web service, builds the frontend and serves its output from Express on the same origin as `/api`, uses `/api/health` as its health check, generates `JWT_SECRET`, and requests `MONGODB_URI` as a secret input. `backend/server.js` serves the built Vite files, falls back to `index.html` for client-side routes while leaving unknown `/api` and `/uploads` paths outside the SPA fallback, and allows Render's documented `RENDER_EXTERNAL_URL` origin so browser module/style requests pass CORS.

The first Render build failed because Render sets `NODE_ENV=production`, which caused npm to omit the frontend's Vite dev dependency. `render.yaml` now uses `npm ci --include=dev --prefix frontend` for the frontend build step. The npm vulnerability counts in the Render log were audit warnings, not the build-stopping error. The updated command follows npm's documented rule that dependencies named by `--include` are installed even if the default omit list includes `dev` ([npm ci documentation](https://docs.npmjs.com/cli/commands/npm-ci/)).

The Render service has **not** been created or deployed. Repository changes must first be committed and pushed to the existing GitHub remote; a Render account connected to that repository is required. The deployer must provide the production MongoDB URI and ensure Atlas network access allows the service to connect. The demo free plan uses ephemeral local storage, so receipts are not durable across service restarts, spin-down, or redeploys. A persistent private receipt store is required before relying on reimbursement upload history in production.

## Known limitations

- MongoDB-backed persistence and full live Admin/Manager/Employee browser workflows remain unverified.
- No lint configuration or script exists.
- Receipt files use local disk storage; production use needs durable private storage and backup/retention operations.
- The README includes six owner-provided screenshots. No screenshots were independently captured during this QA run.
- GitHub live contents/history could not be fetched for independent inspection; committed values should be treated as potentially exposed.
