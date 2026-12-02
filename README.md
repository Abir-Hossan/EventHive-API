# EventHive API

EventHive is a REST API for publishing events and reserving tickets. Organizers manage their own events and capacity. Both attendees and organizers can reserve tickets for eligible events, and each account has its own booking history.

## Stack and architecture

Node.js 22 or 24 LTS, TypeScript in strict mode, Express 5, PostgreSQL through the native pg Pool, Zod, bcrypt, and jsonwebtoken.

Requests go through route middleware and a controller. The service applies ownership and inventory rules, and the repository runs parameterized SQL. The database has three application tables: **users**, **events**, and **bookings**. Booking, cancellation, capacity updates, and event deletion acquire the event row lock before modifying inventory or checking for confirmed tickets. The same PostgreSQL client executes each statement in a transaction. Booking totals use PostgreSQL decimal arithmetic and remain fixed after the booking is created. [PostgreSQL row locks](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS) · [node-postgres transactions](https://node-postgres.com/features/transactions)

| Path | Purpose |
| --- | --- |
| src/app.ts | Express application and ten route registrations |
| src/server.ts | Database connectivity check, HTTP listener, and graceful shutdown |
| src/config/ | Environment validation, connection pool, and transactions |
| src/middleware/ | Authentication, roles, validation, and API errors |
| src/modules/ | Auth, event, and booking controllers, services, and repositories |
| database/schema.sql | Tables, constraints, and indexes |
| tests/api.test.ts | Supertest integration suite using PostgreSQL |
| docs/interview-preparation.md | JWT and role-based authorization interview scripts |

## Local development

Install the latest patch release of Node.js 22 or 24, npm, PostgreSQL, and the psql client. The test toolchain can resolve Vite 7, which requires Node.js 22.12 or later on the Node.js 22 release line. Create a development database and copy .env.example to .env. Fill in DATABASE_URL and JWT_SECRET. Generate a strong secret with the following Node command. [Vite 7 Node.js requirements](https://v7.vite.dev/guide/migration)

~~~bash
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
npm ci
~~~

| Variable | Value |
| --- | --- |
| DATABASE_URL | PostgreSQL connection URL, for example postgresql://USER:PASSWORD@localhost:5432/eventhive |
| JWT_SECRET | Secret used for HS256 token signing and verification |
| JWT_EXPIRES_IN | Default 7d. Accepts positive whole seconds or a suffix of s, m, h, d, or w |
| PORT | Default 5000 |

Run **psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.sql** once against a new database. Supply DATABASE_URL through the shell when running psql since it does not load the application's .env file. In PowerShell use **psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f database/schema.sql**. The database role needs permission to create tables when applying the schema. The application verifies hosted database TLS certificates. Local loopback connections can use PostgreSQL without TLS. [node-postgres TLS](https://node-postgres.com/features/ssl)

~~~bash
npm run dev
npm run typecheck
npm run lint
npm run build
npm start
~~~

After the initial install generates package-lock.json, commit it with the project and use npm ci for subsequent clean installs.

## API contract

Base path **/api/v1**. Send JSON with the Content-Type: application/json header. Protected routes accept either ** Authorisation: Bearer <token>** or ** Authorisation: <token>**. Successful requests return a JSON object with success, message, and data. Dates use ISO 8601. Monetary response values use two-decimal strings to preserve PostgreSQL numeric precision. The price in an event request is a JSON number. IDs and quantities are positive PostgreSQL 32-bit integers.

| Method and path | Access | Success | Error statuses |
| --- | --- | --- | --- |
| POST /api/v1/auth/signup | Public | 201, user profile and timestamps | 400, 409 |
| POST /api/v1/auth/login | Public | 200, token and user summary | 400, 401 |
| POST /api/v1/events | Organizer | 201, event with initial available seats | 400, 401, 403 |
| GET /api/v1/events | Public | 200, event array ordered newest first | 400 |
| GET /api/v1/events/:id | Public | 200, event with organiser ID, name, and email nested under organiser | 400, 404 |
| PATCH /api/v1/events/:id | Owning organizer | 200, updated event | 400, 401, 403, 404 |
| DELETE /api/v1/events/:id | Owning organizer | 200, data null | 400, 401, 403, 404 |
| POST /api/v1/bookings | Authenticated attendee or organizer | 201, confirmed booking | 400, 401, 403, 404 |
| GET /api/v1/bookings | Authenticated account | 200, account's bookings ordered newest first | 401 |
| PATCH /api/v1/bookings/:id/cancel | Booking owner | 200, cancelled booking | 400, 401, 403, 404, 409 |

Every success response contains `success: true`, `message`, and `data`. The following table gives the exact success messages and data shape for each route.

| Endpoint | Message | Data |
| --- | --- | --- |
| POST /api/v1/auth/signup | User registered successfully | `id`, `name`, `email`, `role`, `created_at`, `updated_at` |
| POST /api/v1/auth/login | Login successful | `token` and `user` with `id`, `name`, `email`, `role` |
| POST /api/v1/events | Event created successfully | Event record |
| GET /api/v1/events | Events retrieved successfully | Array of event records |
| GET /api/v1/events/:id | Event retrieved successfully | Event record and nested `organiser` with `id`, `name`, `email` |
| PATCH /api/v1/events/:id | Event updated successfully | Event record |
| DELETE /api/v1/events/:id | Event deleted successfully | `null` |
| POST /api/v1/bookings | Tickets booked successfully | Confirmed booking record |
| GET /api/v1/bookings | Bookings retrieved successfully | Array of booking history entries described below |
| PATCH /api/v1/bookings/:id/cancel | Booking cancelled successfully | Cancelled booking record |

Event and booking record fields are shown in the creation examples below. Timestamps are ISO 8601 strings. The money fields `price` and `total_price` are decimal strings with two fractional digits.

### Signup and login

Signup accepts name, email, password, and an optional role of attendee or organiser. The default is attendee. Login accepts email and password.

~~~json
{"name":"Sarah Connor","email":"sarah@eventhive.com","password":"securePassword123","role":"organiser"}
~~~

~~~json
{"email":"sarah@eventhive.com","password":"securePassword123"}
~~~

~~~json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "token": "<JWT>",
    "user": {"id":1,"name":"Sarah Connor","email":"sarah@eventhive.com","role":"organiser"}
  }
}
~~~

### Events

Create an event with all seven fields shown below. Choose a future date to make the event bookable. PATCH accepts any nonempty subset of those seven fields. Reducing capacity below the number of confirmed tickets returns 400. Changing price only affects new bookings. For listing, ?search=TypeScript performs a case-insensitive substring search of the title and description. DELETE is allowed when there are no confirmed bookings and removes associated cancelled bookings.

~~~json
{
  "title":"TypeScript Masterclass",
  "description":"A deep dive into modular design.",
  "category":"tech",
  "date":"2027-12-10T10:00:00.000Z",
  "location":"Dhaka Tech Hub",
  "total_seats":50,
  "price":1500.00
}
~~~

~~~json
{
  "success": true,
  "message": "Event created successfully",
  "data": {
    "id":1,
    "title":"TypeScript Masterclass",
    "description":"A deep dive into modular design.",
    "category":"tech",
    "date":"2027-12-10T10:00:00.000Z",
    "location":"Dhaka Tech Hub",
    "total_seats":50,
    "available_seats":50,
    "price":"1500.00",
    "organizer_id":1,
    "created_at":"2026-11-27T12:00:00.000Z",
    "updated_at":"2026-11-27T12:00:00.000Z"
  }
}
~~~

An empty search returns data as an empty array. Event deletion returns the following response.

~~~json
{"success":true,"message":"Event deleted successfully","data":null}
~~~

### Bookings

Create a booking with event_id and tickets_booked. The API uses the authenticated account and the current event price. A user cannot book their own event, book a past event, or purchase more tickets than are available.

~~~json
{"event_id":1,"tickets_booked":2}
~~~

~~~json
{
  "success": true,
  "message": "Tickets booked successfully",
  "data": {
    "id":1,"event_id":1,"attendee_id":2,"tickets_booked":2,"total_price":"3000.00","status":"confirmed",
    "created_at":"2026-11-27T12:05:00.000Z","updated_at":"2026-11-27T12:05:00.000Z"
  }
}
~~~

Booking history returns id, tickets_booked, total_price, status, created_at, and a nested event with id, title, date, and location. An account without bookings receives an empty array. Cancellation takes no request body and returns the updated booking. Cancelling before the event restores the reserved seats. Repeating a cancellation returns 409 while the booking exists.

### Errors

~~~json
{
  "success": false,
  "message": "Validation Error",
  "errors": [{"field":"tickets_booked","message":"Too small: expected number to be >=1"}]
}
~~~

The errors array describes validation issues. Other errors contain success and message. Statuses are 200 for successful reads, patches, and deletion, 201 for creation, 400 for invalid input or failed business rules, 401 for invalid credentials or missing, malformed, invalid, or expired tokens, 403 for role or ownership denial, 404 for missing resources, 409 for duplicate email or a conflicting booking state, and 500 for unexpected failures.

## Integration tests

Create a separate database named eventhive_test with a role allowed to create schemas. Set TEST_DATABASE_URL to its direct PostgreSQL connection URL and run npm test. The suite verifies the connected database and isolated search path before creating a random schema. It clears the suite's three tables between cases and drops the generated schema at teardown. Use a direct connection that accepts PostgreSQL startup options for the search path. The suite checks all ten routes, authorization, booking rollback, and concurrent inventory changes. The race tests hold the event row lock and wait for both requests to block before releasing it.

## Deployment

Apply database/schema.sql from a trusted admin environment before the first deploy. For Neon, use the dashboard connection string and keep certificate verification enabled. Store DATABASE_URL and JWT_SECRET in your host's environment settings. Set JWT_EXPIRES_IN if you want an expiry other than 7d. [Neon connection guide](https://neon.com/docs/connect/connect-from-any-app)

- **Render** is the default. Create a Node web service, deploy with Node 22 or 24, set the build command to npm ci && npm run build after committing a lockfile, and set the start command to npm start. The server uses the platform's PORT and listens on 0.0.0.0. [Render Express guide](https://render.com/docs/deploy-node-express-app)
- **Railway** also supports the long-running server. Select Node 22 or 24, use the same build and start commands, and generate a public domain in the service settings. Use hosted PostgreSQL with a verifiable TLS certificate. [Railway start commands](https://docs.railway.com/deployments/start-command)
- **Vercel** is a possible follow-up. Use its Express application export entry point and a pooled PostgreSQL provider connection. This project’s long-running server entry point has not been verified on Vercel. [Vercel Express guide](https://vercel.com/docs/frameworks/backend/express)

After deployment, make a GET request to /api/v1/events to verify both the public API and database access.

| Submission resource | Status |
| --- | --- |
| GitHub repository | [Abir-Hossan/EventHive-API](https://github.com/Abir-Hossan/EventHive-API) |
| Live deployment URL | https://eventhive-api-nbje.onrender.com |
| API testing URL | https://eventhive-api-nbje.onrender.com/api/v1/events |
| Interview video URL | https://drive.google.com/drive/folders/1TQD6ycC7nAeGic-PdwgmZVBwUMP-dqV2?usp=sharing |


If the remote is still empty, initialize the working directory with git init -b main, add the verified source and lockfile, and create a meaningful initial commit. Set origin to the GitHub repository link above, verify the branch and remote, then publish with git push -u origin main.
