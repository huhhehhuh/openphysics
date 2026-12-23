// 최종보고서 아카이브가 DB·저장소와 주고받는 요청을 모은 파일입니다.
// 필요한 DB 설정: docs/sql/final_reports_migration.sql (아직 적용 전이면 안내 문구가 나옵니다)
// 저장 방식은 실험일지 PDF 제출과 같습니다: PDF는 비공개 저장소에, 기록은 final_reports 표에.
import { supabase } from '../../lib/supabase'

export const FINAL_REPORT_BUCKET = 'final-reports'
export const FINAL_REPORT_MAX_MB = 30

export type FinalReport = {
  id: string
  team_id: string
  team_name: string
  report_year: number
  title: string
  summary: string
  file_path: string
  file_name: string
  submitter_student_number: string
  submitter_name: string
  created_at: string
  updated_at: string
}

export type FinalReportInput = {
  title: string
  summary: string
  submitterStudentNumber: string
  submitterName: string
  file: File | null // 수정할 때 파일을 바꾸지 않으면 null
}

const COLUMNS = 'id, team_id, team_name, report_year, title, summary, file_path, file_name, submitter_student_number, submitter_name, created_at, updated_at'

function db() {
  if (!supabase) throw new Error('Supabase 연결 정보(.env)가 설정되지 않았어요.')
  return supabase
}

/** 올해(서울 기준) 연도 */
export function currentReportYear(): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(new Date()))
}

/** DB 오류를 학생이 이해할 수 있는 문장으로 바꿉니다. */
export function finalReportError(error: unknown): string {
  const message = typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error)
  if (message.includes('duplicate key')) return '보고서를 여러 편 올리기 위한 DB 설정(docs/sql/final_reports_migration.sql)이 아직 적용되지 않았어요. 저장소 담당자에게 적용을 요청해 주세요.'
  if (message.includes('row-level security') || message.includes('permission denied')) return '이 작업을 할 권한이 없어요. 팀 계정으로 다시 로그인해 주세요.'
  if (/does not exist|Bucket not found|schema cache/i.test(message)) {
    return '최종보고서 아카이브용 DB 설정(docs/sql/final_reports_migration.sql)이 아직 적용되지 않았어요. 저장소 담당자에게 적용을 요청해 주세요.'
  }
  if (/exceeded|too large|Payload/i.test(message)) return `PDF 파일은 ${FINAL_REPORT_MAX_MB}MB 이하만 올릴 수 있어요.`
  if (message.includes('Failed to fetch') || message.includes('NetworkError')) return '인터넷 연결을 확인한 뒤 다시 시도해 주세요.'
  return `문제가 생겼어요: ${message}`
}

/** 올리기 전에 파일을 확인합니다. 문제가 없으면 null */
export function checkPdf(file: File): string | null {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return 'PDF 파일만 올릴 수 있어요. HWP나 Word는 PDF로 변환해서 올려 주세요.'
  if (file.size > FINAL_REPORT_MAX_MB * 1024 * 1024) return `PDF 파일은 ${FINAL_REPORT_MAX_MB}MB 이하만 올릴 수 있어요.`
  return null
}

/** 아카이브 전체 (모든 팀, 최신 연도·최근 수정 순) */
export async function fetchFinalReports(): Promise<FinalReport[]> {
  const { data, error } = await db().from('final_reports').select(COLUMNS).order('report_year', { ascending: false }).order('updated_at', { ascending: false })
  if (error) throw error
  return data as FinalReport[]
}

/**
 * 우리 팀 최종보고서 올리기·수정하기. existing 이 없으면 새 보고서로 추가합니다.
 * 순서: 새 PDF 업로드 → DB 저장 → (교체였다면) 예전 PDF 삭제.
 * DB 저장에 실패하면 방금 올린 PDF를 지워서 저장소에 쓰레기 파일이 남지 않게 합니다.
 */
export async function saveFinalReport(teamId: string, existing: FinalReport | null, input: FinalReportInput): Promise<void> {
  const year = existing?.report_year ?? currentReportYear()
  let filePath = existing?.file_path ?? ''
  let fileName = existing?.file_name ?? ''
  let uploadedPath: string | null = null

  if (input.file) {
    uploadedPath = `${teamId}/${year}/${crypto.randomUUID()}.pdf`
    const { error } = await db().storage.from(FINAL_REPORT_BUCKET).upload(uploadedPath, input.file, { contentType: 'application/pdf' })
    if (error) throw error
    filePath = uploadedPath
    fileName = input.file.name
  }
  if (!filePath) throw new Error('최종보고서 PDF 파일을 선택해 주세요.')

  const fields = {
    title: input.title.trim(),
    summary: input.summary.trim(),
    file_path: filePath,
    file_name: fileName,
    submitter_student_number: input.submitterStudentNumber.trim(),
    submitter_name: input.submitterName.trim(),
  }
  const { error } = existing
    ? await db().from('final_reports').update(fields).eq('id', existing.id)
    : await db().from('final_reports').insert({ ...fields, team_id: teamId, report_year: year })

  if (error) {
    if (uploadedPath) await db().storage.from(FINAL_REPORT_BUCKET).remove([uploadedPath])
    throw error
  }
  if (uploadedPath && existing?.file_path) {
    await db().storage.from(FINAL_REPORT_BUCKET).remove([existing.file_path])
  }
}

export async function deleteFinalReport(report: FinalReport): Promise<void> {
  const { error } = await db().from('final_reports').delete().eq('id', report.id)
  if (error) throw error
  await db().storage.from(FINAL_REPORT_BUCKET).remove([report.file_path])
}

/** PDF를 잠깐(30분) 열 수 있는 주소를 받아 새 탭으로 엽니다. */
export async function openFinalReportPdf(report: FinalReport): Promise<void> {
  const { data, error } = await db().storage.from(FINAL_REPORT_BUCKET).createSignedUrl(report.file_path, 60 * 30)
  if (error || !data?.signedUrl) throw error ?? new Error('PDF를 열지 못했어요.')
  window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
}

// ---------- 추천 ----------

export type Recommendation = { total: number; mine: boolean }

/** 보고서별 추천 수. 추천용 DB 설정(docs/sql/final_report_recommendations.sql)이 없으면 null 이고, 화면은 추천 없이 동작합니다. */
export async function fetchRecommendations(): Promise<Record<string, Recommendation> | null> {
  const { data, error } = await db().rpc('final_report_recommendation_counts')
  if (error) return null
  return Object.fromEntries((data as (Recommendation & { report_id: string })[]).map((row) => [row.report_id, { total: row.total, mine: row.mine }]))
}

export async function setRecommended(reportId: string, recommended: boolean): Promise<void> {
  const table = db().from('final_report_recommendations')
  const { error } = recommended ? await table.insert({ report_id: reportId }) : await table.delete().eq('report_id', reportId)
  // 다른 기기에서 이미 추천했다면 원하던 상태이므로 오류로 보지 않습니다.
  if (error && error.code !== '23505') throw error
}
