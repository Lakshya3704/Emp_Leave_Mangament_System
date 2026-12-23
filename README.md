# Employee Leave & Reimbursement Management System

A MERN application that gives employees one place to request leave and reimbursement, lets assigned managers review their teams' requests, and lets administrators manage users and complete final reviews.

## Project overview

Leave and expense approvals are often handled through email and spreadsheets. That creates scattered records, unclear ownership, and poor status visibility. This application centralizes employee records, leave balances, requests, receipts, and approval history behind authenticated role-based access.

### Objectives

- Provide clear Admin, Manager, and Employee workspaces.
- Preserve existing Admin and Employee workflows while adding assigned-manager review.
- Validate request data and enforce authorization on the server.
- Track leave balances and request status through review stages.
- Keep receipts private and make them available only through an authorized API request.

## Features by role

### Employee

- Register and sign in; view or update profile details.
- Apply for leave, view leave balance and history, and cancel eligible requests.
- Submit reimbursement requests with a receipt and track their status.
- View request details and updated review results.

### Manager

- View a manager dashboard and assigned employee team.
- Review leave and reimbursement requests belonging to assigned employees.
- Approve a request to send it to Admin final review, or reject it with remarks.
- Cannot access Admin-only routes or another manager's assigned team records.

### Admin

- View dashboard, employees, managers, and request queues.
- Create and manage employees and managers, and assign employees to managers.
- Review requests directly where they use the legacy Admin-first flow, or perform final review after manager approval.
- Manage leave balances and register additional Admin accounts.

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React 18, JavaScript, React Router 6, Axios, Vite 5, CSS modules, Tailwind CSS tooling |
| Backend | Node.js, Express 4, JavaScript ES modules, REST APIs, `express-validator` |
| Database | MongoDB and Mongoose 8 |
| Authentication | JWT (`jsonwebtoken`) and `bcryptjs` |
| Uploads | Multer; local filesystem storage configured by `UPLOAD_DIR` |
| Tests | Node.js built-in test runner (`node:test`) |

Dependency versions and scripts are listed in `backend/package.json` and `frontend/package.json`; their lockfiles record resolved versions. No separate lint script is configured.

## Architecture

The React application calls the Express API with Axios. The API authenticates bearer JWTs, applies role middleware, validates IDs and request data, and uses Mongoose models for persistence. `User.managerId` links employees to managers. Leave and reimbursement records refer to their employee and capture the assigned manager and approval history.

```mermaid
flowchart LR
  Browser[React application] -->|Axios /api requests + JWT| API[Express REST API]
  API --> Auth[JWT and role middleware]
  Auth --> Controllers[Controllers and validation]
  Controllers --> Models[Mongoose models]
  Models --> DB[(MongoDB)]
  Controllers --> Uploads[Private receipt storage]
  Admin[Admin] --> Browser
  Manager[Manager] --> Browser
  Employee[Employee] --> Browser
```

### Folder structure

```text
.
├── backend/
│   ├── config/       # MongoDB connection
│   ├── controllers/  # Auth, Admin, Manager, Employee, leave, balance, reimbursement
│   ├── middleware/   # JWT/role checks, ID validation, upload filtering
│   ├── models/       # User, Leave, LeaveBalance, Reimbursement
│   ├── routes/       # REST route modules
│   ├── seeds/        # Optional non-destructive demo seed
│   ├── tests/        # Backend workflow and authorization tests
│   └── utils/        # Shared workflow, date, pagination, and error helpers
└── frontend/
    ├── src/components/ # Shared UI, layouts, leave components, protected routes
    ├── src/context/    # Authentication context
    ├── src/pages/      # Admin, Manager, Employee and shared pages
    ├── src/services/   # Axios API client
    ├── src/utils/      # Role routing and session storage
    └── tests/          # Frontend auth and role-routing tests
```

## Database design

- **User** has a role enum (`admin`, `manager`, `employee`), unique email and employee ID, active state, profile data, and optional `managerId` self-reference to a manager User.
- **Leave** references an employee User and stores dates, type, computed business-day count, status, optional manager reference, reviewer fields, remarks, and approval history.
- **LeaveBalance** references an employee and is unique by `(employee, year)`. Each leave type has total, used, and pending values.
- **Reimbursement** references an employee User and stores amount, category, expense date, receipt filename, status, payment state, reviewer fields, remarks, and approval history.

```mermaid
erDiagram
  USER ||--o{ USER : manages
  USER ||--o{ LEAVE : submits
  USER ||--o{ LEAVE_BALANCE : owns
  USER ||--o{ REIMBURSEMENT : submits
  USER ||--o{ LEAVE : reviews
  USER ||--o{ REIMBURSEMENT : reviews
```

## Application workflow

```mermaid
sequenceDiagram
  participant E as Employee
  participant A as API
  participant M as Assigned Manager
  participant D as Admin
  E->>A: Submit leave or reimbursement
  A->>A: Validate, persist and assign manager stage
  M->>A: Approve or reject assigned request
  alt Manager approves
    A->>D: Set request to pending_admin
    D->>A: Perform final review
  else Manager rejects
    A->>E: Record rejection and remarks
  end
  A->>E: Return current request status
```

Legacy requests without a manager assignment remain compatible with Admin-first review. For leave, a pending balance is reserved at submission, released on rejection/cancellation, and moved to used on final approval.

## Authentication and authorization

Public registration creates Employees; Admin account creation requires an authenticated Admin. Login returns a JWT and user profile. Protected routes verify the bearer token, load the active user, and apply role checks. The frontend redirects each role to its own dashboard, but server-side middleware is the authorization boundary. Manager request access is checked against the employee's current `managerId` and the request's assigned `managerId`.

## API overview

All routes are prefixed by `/api`. These are route groups from the current Express router configuration; individual controller validation and response fields may vary.

| Route group | Representative routes | Access |
| --- | --- | --- |
| `/auth` | `POST /login`, `POST /register`, `GET /me`, `PUT /profile`, `PUT /change-password`, `POST /register-admin` | Public login/Employee registration; authenticated profile; Admin-only Admin registration |
| `/admin` | `GET /dashboard`, `/employees`, `/admins`, `/managers`; employee/manager create, update, deactivate routes | Admin |
| `/manager` | `GET /dashboard`, `GET /employees` | Manager |
| `/leaves` | `POST /`, `GET /my`, `/my-balance`, `/my-stats`, `/all`, `GET /:id`, `PUT /:id/cancel`, `PUT /:id/review`, `GET /dashboard-stats` | Employee/Manager for own records; Manager team and Admin review; Admin-only stats |
| `/reimbursements` | `POST /`, `GET /my`, `/my-stats`, `/all`, `GET /:id`, `GET /:id/receipt`, `PUT /:id`, `PUT /:id/review`, `DELETE /:id` | Employee own requests; Manager assigned team; Admin final/admin functions |
| `/leave-balances` | `GET /`, `GET /:employeeId`, `PUT /:employeeId`, `POST /reset` | Admin |
| `/health` | `GET /api/health` | Health status and DB connection state |

## Installation and local setup

### Prerequisites

- Node.js 20+ and npm.
- MongoDB available through a connection string.

### Install dependencies

```sh
cd backend
npm install
cd ../frontend
npm install
```

### Optional demo seed

Configure the required seed values in the backend environment and run:

```sh
cd backend
npm run seed
```

The seed script requires Admin and Manager emails/passwords and can create those two accounts without Employee seed configuration. To also create four sample Employees, set `SEED_EMPLOYEE_PASSWORD` and exactly four comma-separated `SEED_EMPLOYEE_EMAILS`; balances and sample leave requests are created for them. The script only creates missing records and preserves existing data. Do not use production credentials for demo seeding.

### Run the application

Run these from separate terminals:

```sh
cd backend && npm run dev
cd frontend && npm run dev
```

### Deploy on Render

The root `render.yaml` defines a single Node web service that installs both locked dependency sets, builds the React frontend, and serves the frontend and `/api` from the same origin. `.node-version` pins Node.js to 22.20.0.

1. Commit and push the project to the existing GitHub repository.
2. In Render, create a Blueprint from that existing repository and select `render.yaml`.
3. When prompted, supply a production `MONGODB_URI` as a Render secret. Use a dedicated database/user and configure MongoDB Atlas network access for Render. Do not put credentials in `render.yaml` or commit a `.env` file.
4. Let Render generate `JWT_SECRET`, deploy, then check `/api/health` at the assigned `onrender.com` URL.

The Blueprint uses Render's Free web-service plan for a demo. Free services spin down after 15 minutes without traffic, then take time to wake. Their filesystem is ephemeral, so locally stored receipt files can disappear on restart, spin-down, or redeploy. Use private persistent storage and an appropriate paid plan before relying on receipt retention. No Render service or URL has been created yet.

## Testing and verification

```sh
cd backend && npm test
cd frontend && npm test && npm run build
```

Most recent recorded local run: backend **14/14 passed**, frontend **3/3 passed**, and Vite production build **passed**. Admin and Manager seed logins were also verified against the configured MongoDB. Backend leave and reimbursement workflow tests stub Mongoose, so persistence of those request types has not been verified. Neither package currently provides a lint script. See `CODE0_DEVELOPMENT_REPORT.md` for the full test scope and limitations.

## Screenshots and demonstration

Screenshots below were supplied by the project owner. Duplicate captures were omitted. Contact-detail screens were left out of this public README to avoid publishing employee emails or phone numbers.

### Login

<p align="center"><img src="docs/screenshots/login.png" alt="Application login page" width="900"></p>

### Employee registration

<p align="center"><img src="docs/screenshots/employee-registration.png" alt="Employee registration page" width="900"></p>

### Admin dashboard

<p align="center"><img src="docs/screenshots/admin-dashboard.png" alt="Admin dashboard" width="900"></p>

### Manager dashboard

<p align="center"><img src="docs/screenshots/manager-dashboard.png" alt="Manager dashboard" width="900"></p>

### Employee reimbursement requests

<p align="center"><img src="docs/screenshots/employee-reimbursements.png" alt="Employee reimbursement request list" width="900"></p>

### Employee leave application

<p align="center"><img src="docs/screenshots/employee-apply-leave.png" alt="Employee leave application page" width="900"></p>

## Known limitations and future enhancements

Known limitations from the current verification:

- Real MongoDB persistence and live three-role browser workflows were not tested in this environment.
- No lint command or lint configuration is present.
- Receipt storage is local filesystem storage; production deployments need durable private storage and operational backup/retention policies.
- The Render Blueprint uses a Free web service for demo deployment; its filesystem is ephemeral and receipts are not durable across restart, spin-down, or redeploy.
- The public GitHub state and historical secret exposure could not be independently inspected from this workspace.

Possible future work includes MongoDB-backed integration tests, frontend component/browser tests, a lint and CI workflow, audit events for user/assignment changes, and private object storage for receipts.


