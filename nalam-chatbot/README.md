# Nalam Academy Assistant (standalone)

This is a separate chatbot application under `nalam-chatbot/`. It does not modify the existing EPFT backend, frontend, database schema, or migration files. It uses fixed, parameterized SELECT queries only; no AI provider, Ollama, Hugging Face, or paid API is required.

## Current scope

- Basic greetings, date, time, and assistant identity.
- Active student list (first 40), student count, and basic student/course/batch details.
- Active course list and course-wise active student count.
- For authorized finance roles only: an individual student's verified paid-this-month amount, verified paid overall, and current pending balance; list students with pending tuition balances; current month's verified tuition collection.
- Unknown or unrelated questions receive a fixed Academy-only response.

The assistant intentionally does not display Aadhaar, certificates, date of birth, addresses, parent details, personal contact numbers, passwords, or document links.

## Security model

1. Sign-in is delegated to the existing EPFT `POST /api/auth/login` endpoint. The chatbot does not read password hashes or store ERP passwords.
2. The existing EPFT JWT is reused and verified with the same `JWT_SECRET`.
3. Each authenticated request rechecks the user's active status and role from PostgreSQL.
4. Student/course queries are available to `super_admin`, `admin`, `incharge`, and `teacher`, matching the existing student-list role policy.
5. Fee/payment queries are limited to `super_admin`, `admin`, and `incharge`, matching the existing payments-list role policy.
6. Each database read runs inside `BEGIN READ ONLY` / `COMMIT`; SQL is fixed in code and all user values are parameterized. No user-provided SQL is accepted.
7. Login and chat endpoints have rate limits; request body size is limited; Helmet security headers and a restrictive content security policy are enabled.
8. Session token is kept in browser `sessionStorage` and cleared on sign-out/session expiry.

**Production recommendation:** create a dedicated PostgreSQL login with SELECT-only, column-level access to the required existing tables. This is a database role/permission setup only; it is not a schema migration and creates no table or column. Do not use a PostgreSQL superuser for the chatbot.

Example one-time DBA setup (adjust database name and role password; run as a database administrator, not from the chatbot):

```sql
CREATE ROLE nalam_chatbot_readonly LOGIN PASSWORD 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD';
GRANT CONNECT ON DATABASE epft TO nalam_chatbot_readonly;
GRANT USAGE ON SCHEMA public TO nalam_chatbot_readonly;
GRANT SELECT (id, full_name, email, role, is_active) ON users TO nalam_chatbot_readonly;
GRANT SELECT (id, student_id, full_name, admission_date, status, course_id, batch_id) ON students TO nalam_chatbot_readonly;
GRANT SELECT (id, course_name, duration, fee_amount, is_free, status) ON courses TO nalam_chatbot_readonly;
GRANT SELECT (id, batch_name, course_id) ON batches TO nalam_chatbot_readonly;
GRANT SELECT (id, student_id, course_id, status, total_fee, discount) ON enrollments TO nalam_chatbot_readonly;
GRANT SELECT (id, enrollment_id, amount, status, payment_date, payment_type) ON payments TO nalam_chatbot_readonly;
```

If the database uses a schema other than `public`, adjust the grants. Do not grant INSERT, UPDATE, DELETE, TRUNCATE, CREATE, or ownership privileges.

## Setup (Windows 10)

1. Install Node.js 20 or newer.
2. Open PowerShell in the `nalam-chatbot` folder.
3. Install the existing EPFT backend dependencies first (from the `backend` folder):

   ```powershell
   npm install
   ```

   The chatbot intentionally has no separate `package.json`. It reuses the backend's already-installed Node modules. From the `nalam-chatbot` folder, set the module path before starting it:

   ```powershell
   $env:NODE_PATH = "..\backend\node_modules"
   ```

4. Copy `.env.example` to `.env` and fill in:
   - `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`: dedicated read-only database account.
   - `EPFT_API_URL`: the existing EPFT backend API base URL, including `/api`. Example for the supplied project configuration: `http://127.0.0.1:5000/api`. Use the actual backend port configured on the server.
   - `JWT_SECRET`: exactly the same strong secret configured in the existing EPFT backend. Do not commit `.env`.
   - `CHATBOT_ALLOWED_ORIGINS`: exact EPFT frontend origin(s), including protocol and port, separated by commas.
5. Start the existing EPFT backend first, then start the chatbot:

   ```powershell
   node .\src\server.js
   ```

6. Start the EPFT frontend and open it normally. The purple floating chat button appears at the bottom-right of every authenticated ERP page. The chatbot service must be reachable on port 5110 from each browser workstation.

## Example questions

- `Hi`
- `What is today's date?`
- `What time is it now?`
- `Show all courses`
- `How many students are there?`
- `Show all students`
- `Ajitha student details`
- `Ajitha course details`
- `Ajitha this month paid fee and pending fee`
- `Show students with pending fees`
- `This month collection`

## Important calculation notes

- “Paid” means payment rows with `status='verified'` only.
- Tuition paid/pending is based on approved enrollments, enrollment `total_fee` less `discount`, and verified payments linked to that enrollment. Pending or rejected payment rows are not counted as paid.
- “Paid this month” uses the India-local month boundaries (`Asia/Kolkata`).
- Monthly collection filters `payment_type='course_fee'` (with legacy NULL values treated as course fee); uniform payments are excluded.
- “Pending balance” is the current outstanding balance across approved enrollments, not just the current month's fee.
- Student lists are capped at 40 per response; matching names may require the full name or Student ID if more than one record matches.

## Limitations / deployment checks

- This is a deterministic query assistant, not a generative AI chatbot. It understands the supported question patterns and returns a fixed fallback for unrelated questions.
- The chatbot API runs separately on port 5110; the ERP frontend contains a small floating chat widget in `Layout.tsx` that calls this API using the existing ERP JWT. No existing backend route or database migration is changed.
- Configure HTTPS/reverse proxy and firewall rules before exposing it beyond localhost/LAN.
- Build/runtime integration with a live EPFT database has not been verified in this environment. Validate against a test database first.
