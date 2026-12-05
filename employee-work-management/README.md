# Employee Work Management System (EWMS)

Enterprise Workforce, Task Approval, GPS/Selfie Attendance, Private S3 Evidence, Multi-Channel Notifications, and Internal Messaging Platform (Admin Web + Employee Mobile).

> Located inside `employee-work-management/` so the root `UrbanShieldAI` project files remain preserved.

## Implemented Phase 1 Status
- **Architecture & Phased Plan**: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- **Local Infrastructure**: [docker-compose.yml](./docker-compose.yml) (PostgreSQL 16, MinIO S3-compatible private storage, Mailpit SMTP, NestJS Backend)
- **PostgreSQL + Prisma Schema**: [backend/prisma/schema.prisma](./backend/prisma/schema.prisma) — 24 normalized UUID tables covering organizations, branches, departments, users, profiles, roles, user_roles, user_sessions, tasks, task_assignments, recurring_schedules, task_submissions, submission_files, attendance_records, attendance_events, attendance_photos, conversations, conversation_members, messages, notifications, notification_deliveries, audit_logs, devices, and otp_verifications.
- **SQL Migration & Super Admin Seed**: [backend/prisma/migrations/0001_init/migration.sql](./backend/prisma/migrations/0001_init/migration.sql) and [backend/prisma/seed.ts](./backend/prisma/seed.ts) (provisions single Super Admin; never allows public Super Admin signup).
- **NestJS Phase 1 Backend**:
  - Mobile OTP request & verify with HMAC-SHA256 hashed OTP storage, constant-time compare, per-mobile rate limit, cooldown, and brute-force lockout
  - Configurable `SmsProvider` (`mock` clearly marked for dev; `webhook` for production gateway)
  - DB-backed session revocation on logout & immediate account-suspension blocking in `JwtAuthGuard`
  - Role-based guards (`RolesGuard`) + query-scoped `AuthorizationPolicyService` + `AuditLog` persistence
  - Swagger/OpenAPI at `/api/docs`

## Setup & Exact Commands

### 1. Environment Variables
```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
```
Update `JWT_ACCESS_SECRET` and `OTP_HMAC_PEPPER` before running in production.

### 2. Local Services (PostgreSQL, MinIO, Mailpit) via Docker Compose
```powershell
cd employee-work-management
docker compose up -d postgres minio mailpit
```

### 3. Backend Database Migrate, Seed & Run
```powershell
cd employee-work-management\backend
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run start:dev
```
- API Health: `http://localhost:4000/api/v1/health`
- Swagger UI: `http://localhost:4000/api/docs`

### 4. Backend Verification Commands (Typecheck, Lint, Unit & E2E Tests)
```powershell
cd employee-work-management\backend
npx prisma validate
npm run typecheck
npm run lint
npm run build
npm run test:unit
npm run test:e2e
```

### 5. Web & Mobile (Scheduled for Phases 2 & 7)
- `web/` (Next.js + Tailwind Admin Dashboard) will run with `npm run dev` on port `3000` once Phase 2 is implemented.
- `mobile/` (Flutter + Dart Employee App) will run with `flutter pub get && flutter run` once Phase 7 is implemented.
