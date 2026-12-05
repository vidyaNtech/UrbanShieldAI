# Employee Work Management System — Architecture & Phased Implementation Plan

> **Note on Existing Workspace**: Preserved in `c:\Users\Hp\UrbanShieldAI\employee-work-management\` so the existing `UrbanShieldAI` application at the repository root remains untouched.

## 1. Monorepo Folder Structure

```text
employee-work-management/
├── docker-compose.yml                 # PostgreSQL 16, MinIO (S3-compatible), Mailpit (dev SMTP), Redis, Backend
├── .env.example                       # Environment template (no real secrets)
├── README.md                          # Setup, run, migration, seed, test, and deployment guide
├── docs/
│   └── ARCHITECTURE.md                # Full system architecture, security controls, and Phase 1-8 roadmap
├── backend/                           # NestJS + TypeScript + Prisma ORM + Swagger API
│   ├── package.json
│   ├── tsconfig.json
│   ├── tsconfig.build.json
│   ├── eslint.config.mjs
│   ├── .env.example
│   ├── Dockerfile
│   ├── prisma/
│   │   ├── schema.prisma              # Normalized 24-table PostgreSQL schema
│   │   ├── migrations/
│   │   │   └── 0001_init/
│   │   │       └── migration.sql      # Reproducible PostgreSQL DDL migration
│   │   └── seed.ts                    # Idempotent single Super Admin + initial org/roles/dev fixtures
│   ├── src/
│   │   ├── main.ts                    # Nest bootstrap, Helmet, ValidationPipe, Swagger (/api/docs)
│   │   ├── app.module.ts
│   │   ├── common/
│   │   │   ├── decorators/            # @CurrentUser, @Roles, @Public
│   │   │   ├── filters/               # Global structured HTTP exception filter
│   │   │   ├── guards/                # JwtAuthGuard, RolesGuard
│   │   │   ├── interceptors/          # Request logging
│   │   │   └── types/                 # AuthenticatedUser, RoleCode enums
│   │   ├── config/                    # Environment configuration & validation
│   │   ├── prisma/                    # PrismaService + PrismaModule
│   │   ├── audit/                     # AuditLogService + AuditModule
│   │   └── auth/
│   │       ├── auth.module.ts
│   │       ├── auth.controller.ts     # OTP request/verify, logout, /me, protected bootstrap, RBAC policy check endpoints
│   │       ├── auth.service.ts        # Constant-time HMAC OTP verification, rate limiting, session tracking
│   │       ├── dto/                   # Class-validator + Swagger DTOs
│   │       ├── providers/
│   │       │   ├── sms-provider.interface.ts
│   │       │   ├── mock-sms.provider.ts       # [MOCK] Local dev console SMS logger
│   │       │   └── webhook-sms.provider.ts    # Configurable HTTP/SMS gateway adapter for production
│   │       └── strategies/            # JWT verification + active session lookup
│   └── test/
│       ├── unit/                      # OTP security, hashing, rate limit, single Super Admin tests
│       └── e2e/                       # Supertest HTTP + RBAC + IDOR + session revocation tests
├── web/                               # Phase 2+: Next.js + React + TypeScript + Tailwind Admin Dashboard
│   └── README.md
└── mobile/                            # Phase 7: Flutter + Dart Employee Mobile Application
    └── README.md
```

## 2. Database Entity Architecture (PostgreSQL)

All 24 tables use `UUID` primary keys (`gen_random_uuid()`), explicit foreign keys, `organization_id` and optional `branch_id` multi-tenant/multi-branch scoping, indexes on query paths, and audit timestamps:

1. `organizations`
2. `branches`
3. `departments`
4. `users`
5. `employee_profiles`
6. `roles`
7. `user_roles`
8. `user_sessions` (hashed JWT/refresh session tokens for logout & immediate suspension revocation)
9. `tasks`
10. `task_assignments`
11. `recurring_schedules`
12. `task_submissions`
13. `submission_files`
14. `attendance_records`
15. `attendance_events`
16. `attendance_photos`
17. `conversations`
18. `conversation_members`
19. `messages`
20. `notifications`
21. `notification_deliveries`
22. `audit_logs`
23. `devices`
24. `otp_verifications` (salted HMAC-SHA256 OTP hashes only — zero plaintext OTPs)

## 3. Security Model & Non-Negotiable Rules

1. **Single Initial Super Admin**: Seeded idempotently via `prisma/seed.ts` or protected one-time bootstrap token (`SUPER_ADMIN_SETUP_TOKEN`) when zero `SUPER_ADMIN` records exist. Public registration of `SUPER_ADMIN` is rejected unconditionally.
2. **Backend Query-Level RBAC**:
   - `SUPER_ADMIN`: Organization-wide control; exclusive authority to manage departments/employees, assign/reassign tasks, and approve/reject submissions.
   - `DEPARTMENT_MANAGER`: Read-scoped to `department_id = caller.departmentId`; denied task creation/assignment and submission approval/rejection at guard & service level.
   - `EMPLOYEE`: Strictly scoped to `user_id = caller.userId` (assigned tasks, own submissions, own attendance, authorized conversations).
3. **OTP Security**:
   - Generated via `crypto.randomInt(100000, 999999)`.
   - Never stored in plaintext; stored as `HMAC-SHA256(pepper, salt + ':' + otp)` and verified with `crypto.timingSafeEqual`.
   - Enforces per-mobile cooldown, sliding-window request rate limit, 5-minute TTL, and max 5 verification attempts before lock.
4. **No Covert Tracking**: Location is only requested/recorded on explicit attendance check-in/check-out actions (Phase 5).

## 4. Phased Delivery Plan

- **Phase 1 (Implemented Now)**: Monorepo layout, Docker Compose, full 24-table PostgreSQL Prisma schema, SQL migration, Super Admin seed, NestJS OTP auth, session revocation, RBAC guards, audit logging, Swagger/OpenAPI, unit + e2e security tests.
- **Phase 2**: Next.js + Tailwind Admin Web Dashboard scaffold, OTP login flow, Departments CRUD, Employees CRUD, Super Admin overview KPIs.
- **Phase 3**: Tasks engine (one-time & recurring daily/weekly/monthly schedules), employee/team assignments, reassignment, overdue tracking, history.
- **Phase 4**: Private S3/MinIO signed URL uploads (images/video/PDF/Word/Excel with MIME + magic-byte + size validation), employee submissions, Super Admin approval/rejection/resubmission workflow.
- **Phase 5**: Attendance module (GPS + selfie check-in/check-out, working hours, late detection, manual exception & correction requests, admin review).
- **Phase 6**: Reports (PDF & Excel exports), multi-channel Notifications (in-app, email, WhatsApp Business API, FCM push) with delivery logs, Internal Chat (authorized DM & task threads).
- **Phase 7**: Flutter + Dart Employee Mobile App with English (`en`) & Kannada (`kn`) localization files.
- **Phase 8**: Full end-to-end automated verification, security hardening review, and production deployment runbook.
