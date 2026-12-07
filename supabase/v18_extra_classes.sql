-- V18: extra (evening) classes. Only days ma'am adds one have it; the daily morning attendance stays as is.
create table public.extra_classes (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  class_time time not null,
  subject text not null default 'English',
  note text not null default '',
  status text check (status in ('present','absent')),
  created_at timestamptz not null default now()
);
create index on public.extra_classes (day);
alter table public.extra_classes enable row level security;
create policy "read extra classes" on public.extra_classes for select using (auth.uid() is not null);
create policy "teacher extra classes" on public.extra_classes for all
  using (public.my_role() = 'teacher') with check (public.my_role() = 'teacher');
