-- 갤러리(사진·영상 기록)용 DB 설정
-- Supabase SQL Editor에서 전체를 실행하세요. 다시 실행해도 기존 기록은 지워지지 않습니다.
--
-- 하는 일
--   1. gallery_records: 기록 한 건 (연도, 팀 이름, 제목, 설명)
--   2. gallery_media: 기록에 속한 사진 파일과 유튜브 영상 목록 (영상은 유튜브 영상 ID만 저장)
--   3. gallery 저장소 (비공개, 사진 JPEG, 파일당 10MB 이하)
--   4. 권한
--      - 보기: 로그인한 모든 팀과 교사
--      - 올리기·수정·삭제: 팀은 자기 팀 기록만, 교사는 전체
--
-- 팀 계정을 삭제해도 기록은 남습니다(team_id만 비워지고 team_name은 유지).

begin;

create table if not exists public.gallery_records (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams(id) on delete set null,
  team_name text not null default '',
  year integer not null default extract(year from (now() at time zone 'Asia/Seoul'))::integer,
  title text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  constraint gallery_records_team_name_not_blank check (length(btrim(team_name)) between 1 and 60),
  constraint gallery_records_title_valid check (length(btrim(title)) > 0 and length(title) <= 120),
  constraint gallery_records_description_length check (length(description) <= 1000),
  constraint gallery_records_year_range check (year between 2000 and 2100)
);

create index if not exists gallery_records_year_time on public.gallery_records(year desc, created_at desc);
create index if not exists gallery_records_team on public.gallery_records(team_id);

create table if not exists public.gallery_media (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.gallery_records(id) on delete cascade,
  kind text not null check (kind in ('photo', 'video')),
  file_path text unique,
  thumb_path text,
  caption text not null default '' check (length(caption) <= 200),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  -- 다른 기록의 파일을 가리키지 못하게 합니다.
  constraint gallery_media_file_in_record check (file_path like record_id::text || '/%'),
  constraint gallery_media_thumb_in_record check (thumb_path is null or thumb_path like record_id::text || '/%')
);

-- 영상 파일을 받던 이전 버전의 SQL을 이미 실행했어도 유튜브 방식으로 바뀌도록 합니다.
alter table public.gallery_media
  add column if not exists youtube_id text,
  alter column file_path drop not null;

alter table public.gallery_media drop constraint if exists gallery_media_source_valid;
alter table public.gallery_media add constraint gallery_media_source_valid check (
  (kind = 'photo' and file_path is not null and youtube_id is null)
  or (kind = 'video' and file_path is null and thumb_path is null
      and youtube_id is not null and youtube_id ~ '^[A-Za-z0-9_-]{11}$')
);

create index if not exists gallery_media_record_order on public.gallery_media(record_id, sort_order);

-- 현재 등록된 팀의 기록이면 팀 이름을 teams 표에서 채웁니다. (예전 팀은 교사가 이름을 직접 입력)
create or replace function private.fill_gallery_team_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.team_id is not null then
    select name into new.team_name from public.teams where id = new.team_id;
  end if;
  return new;
end;
$$;

drop trigger if exists gallery_records_fill_team_name on public.gallery_records;
create trigger gallery_records_fill_team_name
before insert or update on public.gallery_records
for each row execute function private.fill_gallery_team_name();

-- 이 기록을 고칠 수 있는 계정인지 확인합니다. (팀은 자기 팀 기록, 교사는 전체)
create or replace function private.can_edit_gallery_record(p_record_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.gallery_records
    where id::text = p_record_id
      and (private.is_teacher() or team_id = private.current_team_id())
  );
$$;

revoke all on function private.fill_gallery_team_name() from public;
revoke all on function private.can_edit_gallery_record(text) from public;
grant execute on function private.can_edit_gallery_record(text) to authenticated;

alter table public.gallery_records enable row level security;
alter table public.gallery_media enable row level security;

-- Supabase가 새 테이블에 자동으로 주는 넓은 권한을 거두고, 필요한 권한만 줍니다.
revoke all on public.gallery_records, public.gallery_media from public, anon, authenticated;
grant select, delete on public.gallery_records, public.gallery_media to authenticated;
grant insert (team_id, team_name, year, title, description) on public.gallery_records to authenticated;
grant update (team_id, team_name, year, title, description) on public.gallery_records to authenticated;
grant insert (record_id, kind, file_path, thumb_path, youtube_id, caption, sort_order) on public.gallery_media to authenticated;
grant update (caption, sort_order) on public.gallery_media to authenticated;

drop policy if exists gallery_records_read on public.gallery_records;
create policy gallery_records_read on public.gallery_records
for select to authenticated using (true);

drop policy if exists gallery_records_insert on public.gallery_records;
create policy gallery_records_insert on public.gallery_records
for insert to authenticated
with check ((select private.is_teacher()) or team_id = (select private.current_team_id()));

drop policy if exists gallery_records_update on public.gallery_records;
create policy gallery_records_update on public.gallery_records
for update to authenticated
using ((select private.is_teacher()) or team_id = (select private.current_team_id()))
with check ((select private.is_teacher()) or team_id = (select private.current_team_id()));

drop policy if exists gallery_records_delete on public.gallery_records;
create policy gallery_records_delete on public.gallery_records
for delete to authenticated
using ((select private.is_teacher()) or team_id = (select private.current_team_id()));

drop policy if exists gallery_media_read on public.gallery_media;
create policy gallery_media_read on public.gallery_media
for select to authenticated using (true);

drop policy if exists gallery_media_insert on public.gallery_media;
create policy gallery_media_insert on public.gallery_media
for insert to authenticated
with check (private.can_edit_gallery_record(record_id::text));

drop policy if exists gallery_media_update on public.gallery_media;
create policy gallery_media_update on public.gallery_media
for update to authenticated
using (private.can_edit_gallery_record(record_id::text))
with check (private.can_edit_gallery_record(record_id::text));

drop policy if exists gallery_media_delete on public.gallery_media;
create policy gallery_media_delete on public.gallery_media
for delete to authenticated
using (private.can_edit_gallery_record(record_id::text));

-- 비공개 저장소: 파일은 '<기록 id>/<무작위 이름>' 경로에 저장합니다.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery', 'gallery', false, 10485760, array['image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists gallery_files_read on storage.objects;
create policy gallery_files_read on storage.objects
for select to authenticated
using (bucket_id = 'gallery');

drop policy if exists gallery_files_insert on storage.objects;
create policy gallery_files_insert on storage.objects
for insert to authenticated
with check (bucket_id = 'gallery' and private.can_edit_gallery_record((storage.foldername(name))[1]));

drop policy if exists gallery_files_delete on storage.objects;
create policy gallery_files_delete on storage.objects
for delete to authenticated
using (bucket_id = 'gallery' and private.can_edit_gallery_record((storage.foldername(name))[1]));

commit;

-- 웹 API가 새 테이블을 바로 인식하도록 합니다.
notify pgrst, 'reload schema';
