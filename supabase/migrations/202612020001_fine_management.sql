create table public.mess_fines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  hostel_id uuid not null references public.hostels(id) on delete cascade,
  bill_month date not null check (extract(day from bill_month) = 1),
  fine_name text not null check (char_length(trim(fine_name)) between 1 and 160),
  adjustment_type text not null check (adjustment_type in ('days', 'amount')),
  adjustment_value numeric(12, 2) not null check (adjustment_value > 0),
  direction text not null check (direction in ('add', 'reduce')),
  status text not null default 'unpublished' check (status in ('published', 'unpublished')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mess_fines_days_are_whole check (adjustment_type <> 'days' or adjustment_value = trunc(adjustment_value))
);

create index mess_fines_hostel_month_idx on public.mess_fines (hostel_id, bill_month desc, created_at desc);
create index mess_fines_tenant_month_idx on public.mess_fines (tenant_id, bill_month desc);

create table public.mess_fine_students (
  fine_id uuid not null references public.mess_fines(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (fine_id, student_id)
);

create index mess_fine_students_student_idx on public.mess_fine_students (student_id, fine_id);

create or replace function public.student_can_read_fine(p_fine_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.mess_fines f
    join public.mess_fine_students fs on fs.fine_id = f.id
    join public.students s on s.id = fs.student_id
    where f.id = p_fine_id
      and f.status = 'published'
      and s.user_id = auth.uid()
  );
$$;

revoke all on function public.student_can_read_fine(uuid) from public;
grant execute on function public.student_can_read_fine(uuid) to authenticated;

alter table public.mess_fines enable row level security;
alter table public.mess_fine_students enable row level security;

create policy "students read published fines assigned to them" on public.mess_fines
  for select to authenticated
  using (public.student_can_read_fine(id));

create policy "students read their published fine assignments" on public.mess_fine_students
  for select to authenticated
  using (
    student_id in (select id from public.students where user_id = auth.uid())
    and public.student_can_read_fine(fine_id)
  );

revoke all on public.mess_fines, public.mess_fine_students from anon, authenticated;
grant select on public.mess_fines, public.mess_fine_students to authenticated;
grant all on public.mess_fines, public.mess_fine_students to service_role;

notify pgrst, 'reload schema';
