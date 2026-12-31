# Home Services (test project)

- `backend/` NestJS API (Prisma, PostgreSQL)
- `admin/`   React + TypeScript admin panel
- `mobile/`  Flutter app (customer and provider roles)
- `docs/`    API notes, database diagram, decisions

## Setup order
Generate the three projects in a new empty folder, then unzip this scaffold over it.

    npx @nestjs/cli new backend --skip-git
    npm create vite@latest admin -- --template react-ts
    flutter create --project-name home_services mobile

Then start the database: `docker compose up -d`
Copy `backend/.env.example` to `backend/.env`.

## Conventions
- Backend: each module holds its controller, service, module file and `dto/`.
- Mobile: each feature has `data/` (API), `domain/` (models), `presentation/` (screens, state).
- `serviceops/mock` stands in for the real ServiceOps system.
