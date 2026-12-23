-- 밤 10시(한국 시간)가 지난 출석을 자동으로 종료합니다. (사유: 10시 이후)
-- beta_feedback_migration.sql 다음에 실행하세요. 여러 번 실행해도 괜찮습니다.
begin;

-- 출석을 시작한 날의 밤 10시
create or replace function private.attendance_cutoff(p_started_at timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select (date_trunc('day', p_started_at at time zone 'Asia/Seoul') + interval '22 hours') at time zone 'Asia/Seoul';
$$;

-- 10시가 지난 출석을 모두 종료합니다. 늦게 실행돼도 종료 시각은 그날 밤 10시로 남습니다.
create or replace function public.close_expired_attendance()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.attendance
  set ended_at = greatest(started_at, private.attendance_cutoff(started_at)),
      end_reason = '10시 이후'
  where ended_at is null
    and private.attendance_cutoff(started_at) <= now();
$$;

create or replace function public.start_attendance(p_op_day_id uuid default null)
returns public.attendance
language plpgsql
security definer
set search_path = ''
as $$
declare
  team_uuid uuid := private.current_team_id();
  day_date date;
  result public.attendance;
begin
  if team_uuid is null then
    raise exception 'Team account required';
  end if;
  if private.attendance_cutoff(now()) <= now() then
    raise exception 'Attendance is closed after 10 PM';
  end if;

  if p_op_day_id is not null then
    select date into day_date from public.op_days where id = p_op_day_id;
    if day_date is null or day_date <> (now() at time zone 'Asia/Seoul')::date then
      raise exception 'Attendance can only start on the scheduled day';
    end if;
  end if;

  perform public.close_expired_attendance();

  insert into public.attendance (team_id, op_day_id)
  values (team_uuid, p_op_day_id)
  returning * into result;

  return result;
end;
$$;

create or replace function public.finish_attendance_by_id(p_attendance_id uuid, p_reason text)
returns public.attendance
language plpgsql
security definer
set search_path = ''
as $$
declare
  team_uuid uuid := private.current_team_id();
  result public.attendance;
begin
  if team_uuid is null then
    raise exception 'Team account required';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'End reason is required';
  end if;

  perform public.close_expired_attendance();

  update public.attendance
  set ended_at = clock_timestamp(), end_reason = btrim(p_reason)
  where id = p_attendance_id
    and team_id = team_uuid
    and ended_at is null
  returning * into result;

  if not found then
    -- 제출하는 사이 10시가 지나 자동 종료됐다면 그 기록을 돌려줍니다.
    select * into result from public.attendance
    where id = p_attendance_id and team_id = team_uuid and end_reason = '10시 이후';
    if not found then
      raise exception 'Active attendance not found';
    end if;
  end if;
  return result;
end;
$$;

revoke all on function private.attendance_cutoff(timestamptz) from public;
revoke all on function public.close_expired_attendance() from public, anon;
grant execute on function public.close_expired_attendance() to authenticated;

commit;

-- 매일 밤 10시(한국 시간 = UTC 13시)에 실행하고, 5분·10분 뒤에 한 번씩 더 확인합니다.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('close-expired-attendance', '0,5,10 13 * * *', 'select public.close_expired_attendance()');

-- 이미 10시가 지난 채 '진행 중'으로 남아 있던 기록도 지금 정리합니다.
select public.close_expired_attendance();

notify pgrst, 'reload schema';
