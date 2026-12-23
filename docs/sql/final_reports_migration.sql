-- 최종보고서 아카이브용 DB 설정
-- Supabase SQL Editor에서 전체를 실행하세요. 다시 실행해도 기존 보고서는 지워지지 않습니다.
--
-- 하는 일
--   1. final_reports 테이블: 팀별 최종보고서, 개수 제한 없음 (제목, 한 줄 요약, PDF 경로, 제출자)
--   2. final-reports 저장소(비공개, PDF만, 30MB 이하)
--   3. 권한
--      - 읽기: 로그인한 모든 팀과 교사 (아카이브이므로 다른 팀 보고서도 열람 가능)
--      - 올리기·수정·삭제: 자기 팀 것만. 교사는 모든 팀 것을 삭제 가능
--   4. team_name 은 DB가 teams 표에서 자동으로 채움
--      (팀 계정은 다른 팀 이름을 직접 읽을 권한이 없어서, 아카이브에 팀 이름을 보여 주려고 함께 저장)
--
-- 기존 테이블·정책은 바꾸지 않습니다. 실험일지(journals)와 완전히 별개입니다.

begin;

create table if not exists public.final_reports (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  team_name text not null default '',
  report_year integer not null default extract(year from (now() at time zone 'Asia/Seoul'))::integer,
  title text not null,
  summary text not null default '',
  file_path text not null,
  file_name text not null,
  submitter_student_number text not null,
  submitter_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint final_reports_title_not_blank check (length(btrim(title)) > 0),
  constraint final_reports_title_length check (length(title) <= 120),
  constraint final_reports_summary_length check (length(summary) <= 300)
);

-- 한 해에 한 편만 올릴 수 있던 이전 버전의 제한을 없앱니다.
alter table public.final_reports drop constraint if exists final_reports_one_per_team_year;

create index if not exists final_reports_year_time on public.final_reports(report_year desc, updated_at desc);

-- team_name 을 teams 표에서 채우고, 수정할 때 updated_at 을 갱신합니다.
create or replace function private.fill_final_report_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select name into new.team_name from public.teams where id = new.team_id;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists final_reports_fill_fields on public.final_reports;
create trigger final_reports_fill_fields
before insert or update on public.final_reports
for each row execute function private.fill_final_report_fields();

revoke all on function private.fill_final_report_fields() from public;

alter table public.final_reports enable row level security;

-- Supabase가 새 테이블에 자동으로 주는 넓은 권한을 거두고, 필요한 권한만 줍니다.
revoke all on public.final_reports from public, anon, authenticated;
grant select, delete on public.final_reports to authenticated;
grant insert (team_id, report_year, title, summary, file_path, file_name, submitter_student_number, submitter_name)
  on public.final_reports to authenticated;
grant update (title, summary, file_path, file_name, submitter_student_number, submitter_name)
  on public.final_reports to authenticated;

drop policy if exists final_reports_read on public.final_reports;
create policy final_reports_read on public.final_reports
for select to authenticated
using (true);

drop policy if exists final_reports_team_insert on public.final_reports;
create policy final_reports_team_insert on public.final_reports
for insert to authenticated
with check (team_id = (select private.current_team_id()));

drop policy if exists final_reports_team_update on public.final_reports;
create policy final_reports_team_update on public.final_reports
for update to authenticated
using (team_id = (select private.current_team_id()))
with check (team_id = (select private.current_team_id()));

drop policy if exists final_reports_delete on public.final_reports;
create policy final_reports_delete on public.final_reports
for delete to authenticated
using (
  team_id = (select private.current_team_id())
  or (select private.is_teacher())
);

-- 비공개 저장소: 파일은 '<팀 id>/<연도>/<무작위 이름>.pdf' 경로에 저장합니다.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('final-reports', 'final-reports', false, 31457280, array['application/pdf'])
on conflict (id) do update
set public = false,
    file_size_limit = 31457280,
    allowed_mime_types = array['application/pdf'];

drop policy if exists final_reports_files_team_insert on storage.objects;
create policy final_reports_files_team_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'final-reports'
  and (storage.foldername(name))[1] = (select private.current_team_id())::text
);

drop policy if exists final_reports_files_read on storage.objects;
create policy final_reports_files_read on storage.objects
for select to authenticated
using (bucket_id = 'final-reports');

drop policy if exists final_reports_files_delete on storage.objects;
create policy final_reports_files_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'final-reports'
  and (
    (select private.is_teacher())
    or (storage.foldername(name))[1] = (select private.current_team_id())::text
  )
);

commit;

-- 웹 API가 새 테이블을 바로 인식하도록 합니다.
notify pgrst, 'reload schema';
