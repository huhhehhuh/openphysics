-- 최종보고서 '추천' 기능. final_reports_migration.sql 다음에 실행하세요. 여러 번 실행해도 괜찮습니다.
-- 로그인 계정 하나가 보고서마다 한 번씩 추천할 수 있고, 누가 추천했는지는 다른 사람에게 보이지 않습니다.
begin;

create table if not exists public.final_report_recommendations (
  report_id uuid not null references public.final_reports(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);

alter table public.final_report_recommendations enable row level security;

revoke all on public.final_report_recommendations from public, anon, authenticated;
grant select, delete on public.final_report_recommendations to authenticated;
grant insert (report_id) on public.final_report_recommendations to authenticated;

drop policy if exists final_report_recommendations_own on public.final_report_recommendations;
create policy final_report_recommendations_own on public.final_report_recommendations
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- 보고서별 추천 수와 내가 추천했는지만 알려 줍니다.
create or replace function public.final_report_recommendation_counts()
returns table (report_id uuid, total bigint, mine boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select r.report_id, count(*), bool_or(r.user_id = (select auth.uid()))
  from public.final_report_recommendations r
  group by r.report_id;
$$;

revoke all on function public.final_report_recommendation_counts() from public, anon;
grant execute on function public.final_report_recommendation_counts() to authenticated;

commit;

notify pgrst, 'reload schema';
