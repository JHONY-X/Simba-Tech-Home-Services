# Task: Build the backend for the Home Services MVP

## Context
A marketplace in Ethiopia where customers book household services from independent professionals and companies. A Flutter app (customers, providers) and a React admin panel use this API. Confirmed bookings are sent to an external system, ServiceOps, which we simulate. The full SRS is in `docs/` if present. This prompt defines the scope; where the two differ, follow this prompt and tell me.

## Stack
NestJS, TypeScript (strict), PostgreSQL, Prisma, Passport JWT, Argon2, class-validator, Swagger (`@nestjs/swagger`), `@nestjs/schedule`, `@nestjs/throttler`, Cloudinary, Jest and Supertest.
Use current stable versions and follow their official docs. Work only in `backend/`, keeping its existing folder structure. No Redis, Kafka or microservices.

## Roles
`CUSTOMER`, `INDIVIDUAL_PROVIDER`, `COMPANY_OWNER`, `ADMIN`. One user may hold several roles and switches the active one. Admins are created only by the seed script. Company staff accounts are out of scope.

## Data model
User, UserRole, RefreshToken, OtpCode, Address, Provider, ProviderDocument, ProviderServiceArea, Availability, Category (with parent), Service, Booking, BookingStatusHistory, Payment, Review, Notification, AuditLog, OutboxMessage, InboxEvent.

## Features
1. **Auth:** register with phone and password, OTP verification, login, refresh with rotation, logout, password reset.
2. **Profile:** own profile, role switching, address CRUD.
3. **Providers:** individual and company registration, document upload, service areas, availability. Admin approves, rejects (with reason) or suspends.
4. **Catalog:** admin manages categories; approved providers manage their services (fixed or starting-from price).
5. **Search:** by keyword, category, city, provider type, price and rating, with pagination and sorting.
6. **Bookings:** create, list, view, accept, reject (with reason), cancel.
7. **Payments:** a `PaymentProvider` interface with a manual implementation and Chapa test mode.
8. **Reviews:** one per completed booking, by its customer, rating 1 to 5.
9. **Notifications:** in-app only; list and mark as read.
10. **Admin:** dashboard counts, customers, providers, service moderation, bookings, audit logs.

## Booking lifecycle
`PENDING_PROVIDER → AWAITING_PAYMENT → CONFIRMED → AWAITING_SERVICEOPS → ACCEPTED → SCHEDULED → IN_PROGRESS → COMPLETED`
Also `REJECTED`, `CANCELLED` and `RESOLUTION_REQUIRED` (ServiceOps rejects).
- Enforce transitions in one service; reject invalid ones with 409.
- Customers may cancel before `IN_PROGRESS`. Refunds are out of scope; flag paid cancellations for admin follow-up.
- Every change writes BookingStatusHistory.

## Business rules
- Only approved providers appear in search or receive bookings.
- A booking stores a snapshot of price and scope.
- The provider must cover the address's city.
- `POST /bookings` requires an `Idempotency-Key` header.
- Money is stored as integer santim (ETB).
- Mark a payment successful only after server-side verification. Verify webhook signatures, check amount and currency, and handle duplicates safely. Manual payments are confirmed by an admin.

## ServiceOps integration
- On confirmation, write the status change and an OutboxMessage in one transaction.
- A scheduled job delivers pending messages with an idempotency key, backoff and a maximum attempt count. Admins can view and retry failures.
- `serviceops/mock` accepts requests and sends status events back to an authenticated webhook. Deduplicate events in InboxEvent and ignore out-of-order ones.

## Security
- Check roles and record ownership on the server for every protected route.
- Validate input with whitelisting, rate-limit auth and OTP routes, and set CORS from env.
- OTPs are hashed, expire and limit attempts. `OTP_MODE=mock` uses `MOCK_OTP`.
- Uploads: JPEG, PNG or PDF, size-limited. Identity documents are private.
- Never log or return passwords, tokens or private document links. No secrets in code.

## API standards
Prefix `/api/v1`, REST, one consistent error format, ISO 8601 UTC dates, Swagger at `/api/docs`.

## How to work
Do one phase at a time. After each, run lint, build and tests, summarise what changed and why in simple language, list your assumptions, then **stop and wait for me**.
1. Setup, config, Prisma schema, migration, seed (fake data: one user per role, sample categories)
2. Auth and roles
3. Profiles, addresses, providers, uploads, approval
4. Categories, services, search
5. Bookings and payments
6. ServiceOps outbox and mock
7. Reviews, notifications, admin
8. End-to-end test of the full flow, README, `.env.example`, deployment notes

## Done when
A provider registers, an admin approves them, they publish a service, a customer books it, the provider accepts, payment is confirmed, the mock ServiceOps completes it and the customer reviews it. Tests cover this flow, forbidden access, invalid transitions, duplicate requests and ServiceOps downtime.
