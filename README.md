# DigiMessBook production

The React frontend is in `client/`. Supabase schema, migrations, and Edge Functions are in `supabase/`.

## Production data

The production migrations and seed establish the DigiMessBook tenant and its three mess halls: MH 1, MH 2, and MH 3. They do not create Auth users, students, or meal records. Add students later through the super-admin dashboard.

## Vercel

The production Vercel project uses `client/` as its root directory and builds with `npm run build` into `dist/`. Configure these Production environment variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (the Supabase publishable key)

The production branch is `codex/production`. Vercel deploys commits pushed to that branch.

## Supabase

Apply migrations only to the dedicated production project and deploy the `super-admin` and `mess-admin` Edge Functions. The functions use Supabase's built-in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; never expose the service-role key to the browser.

Student accounts use their admission number as the initial password when one is present. Otherwise, the super-admin function reads `DEFAULT_STUDENT_PASSWORD` from the production Edge Function secrets. Keep that setting in Supabase, not in frontend code or Git. Student password resets from the admin dashboard use the same rule.

Create the super-admin user in Supabase Auth and set its app metadata to `{"role":"super_admin"}`. The dashboard checks this role server-side.

## Meal and billing data

The student dashboard supports the previous, current, and next month. New student records receive default meal rows for the supported date range. A monthly database job removes meal-day and mess-calendar rows older than the previous month. The retained boundary day preserves adjacent leave calculations. Admins can delete meal data for a selected month; the student account and audit history remain.

Super admins can prepare and publish a monthly bill for each hostel. A published bill combines fixed items and a daily mess rate with each student's extras and fines. Students see the total and breakdown for published bill months. Billing tables start empty and do not change existing student or meal records.

## Fine management (version 4.3.7)

Mess admins can create, assign, publish, unpublish, and remove hostel-scoped monthly fine adjustments for days or amounts. Students see published adjustments assigned to them in their month summary and bill. The Days Download page includes final billable days and fine totals in its exports. The `mess_fines` and `mess_fine_students` tables are added by migration `202612020001_fine_management.sql`; the migration creates no student, user, meal, or fine records.
