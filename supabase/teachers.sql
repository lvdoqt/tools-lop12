-- Chạy trong Supabase SQL Editor để tạo bảng quản lý giáo viên chấm thi.
-- Mỗi giáo viên có tài khoản riêng; dữ liệu kỳ thi cách ly theo teacher_id.

create table if not exists public.teachers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 100),
  code        text not null unique check (char_length(code) between 3 and 50),
  password_hash text not null,
  subject     text not null default 'Toán học' check (char_length(subject) <= 100),
  school      text not null default '' check (char_length(school) <= 200),
  classes     text[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Index nhanh theo code (dùng khi đăng nhập)
create unique index if not exists teachers_code_idx on public.teachers (lower(code));

-- Bảo mật RLS: chỉ service_role (backend) được đọc/ghi
alter table public.teachers enable row level security;
revoke all on public.teachers from anon, authenticated;
grant select, insert, update, delete on public.teachers to service_role;

-- Trigger tự cập nhật updated_at
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists teachers_updated_at on public.teachers;
create trigger teachers_updated_at
  before update on public.teachers
  for each row execute function public.set_updated_at();
