// 최종보고서 아카이브 화면 (팀·교사 공용)
// 평소에는 목록만 보이고, 올리기 칸은 버튼을 눌렀을 때만 펼칩니다. 우리 팀 보고서는 목록에서 바로 수정합니다.
// 교사 화면에서는 team 없이 사용합니다: 올리기·수정 대신 모든 보고서에 삭제 버튼이 나옵니다.
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  checkPdf, deleteFinalReport, fetchFinalReports, fetchRecommendations, finalReportError, FINAL_REPORT_MAX_MB,
  openFinalReportPdf, saveFinalReport, setRecommended, type FinalReport, type Recommendation,
} from '../finalReportApi'

type Props = { team: { id: string; name: string } | null }
type Sort = 'recent' | 'recommended'

const SORT_LABELS: Record<Sort, string> = { recent: '최신순', recommended: '추천순' }
const NONE: Recommendation = { total: 0, mine: false }

export default function ArchiveScreen({ team }: Props) {
  const [reports, setReports] = useState<FinalReport[]>([])
  const [recommendations, setRecommendations] = useState<Record<string, Recommendation> | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // 올리고 나면 값을 바꿔서 입력 칸을 비웁니다.
  const [formKey, setFormKey] = useState(0)

  // 저장·삭제 뒤에도 이 함수로 목록만 바꿔서, 입력하던 내용이 사라지지 않게 합니다.
  const refresh = useCallback(async () => {
    try {
      const [nextReports, nextRecommendations] = await Promise.all([fetchFinalReports(), fetchRecommendations()])
      setReports(nextReports)
      setRecommendations(nextRecommendations)
      setLoadError('')
    } catch (cause) {
      setLoadError(finalReportError(cause))
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    await refresh()
    setLoading(false)
  }, [refresh])

  useEffect(() => { void load() }, [load])

  async function open(report: FinalReport) {
    setError('')
    try {
      await openFinalReportPdf(report)
    } catch (cause) {
      setError(finalReportError(cause))
    }
  }

  async function toggleRecommend(report: FinalReport) {
    const before = recommendations?.[report.id] ?? NONE
    const show = (next: Recommendation) => setRecommendations((current) => ({ ...current, [report.id]: next }))
    setError('')
    setPendingId(report.id)
    show({ mine: !before.mine, total: before.total + (before.mine ? -1 : 1) })
    try {
      await setRecommended(report.id, !before.mine)
    } catch (cause) {
      show(before)
      setError(finalReportError(cause))
    } finally {
      setPendingId(null)
    }
  }

  // 교사 전용: 권한은 DB의 RLS가 최종 확인합니다.
  async function removeAsTeacher(report: FinalReport) {
    if (!window.confirm(`${report.team_name} 팀의 '${report.title}' 보고서와 PDF 파일을 삭제할까요?\n\n삭제하면 복구할 수 없습니다.`)) return
    setError('')
    setPendingId(report.id)
    try {
      await deleteFinalReport(report)
      setReports((current) => current.filter((item) => item.id !== report.id))
    } catch (cause) {
      setError(finalReportError(cause))
    } finally {
      setPendingId(null)
    }
  }

  // 검색: 제목·요약·팀 이름·제출자 이름에서 찾습니다.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? reports.filter((r) => [r.title, r.summary, r.team_name, r.submitter_name].some((v) => v.toLowerCase().includes(q))) : reports
  }, [reports, query])

  // 최신순은 연도별로 묶고, 추천순은 모든 연도를 한 줄로 세웁니다. (추천 수가 같으면 최신순)
  const groups = useMemo<{ title: string; list: FinalReport[] }[]>(() => {
    if (sort === 'recommended') {
      const total = (r: FinalReport) => recommendations?.[r.id]?.total ?? 0
      return [{ title: '', list: [...filtered].sort((a, b) => total(b) - total(a)) }]
    }
    return [...new Set(filtered.map((r) => r.report_year))]
      .sort((a, b) => b - a)
      .map((year) => ({ title: `${year}년`, list: filtered.filter((r) => r.report_year === year) }))
  }, [filtered, sort, recommendations])

  return (
    <section className="archive-screen">
      <header className="library-head">
        <h1>아카이브</h1>
        {team && <button type="button" className="library-toggle" aria-expanded={adding} aria-controls="archive-upload" onClick={() => { setNotice(''); setAdding(!adding) }}>{adding ? '접기' : '보고서 올리기'}</button>}
      </header>

      {team && (
        <div id="archive-upload" className="library-panel" hidden={!adding}>
          <ReportForm
            key={formKey}
            teamId={team.id}
            report={null}
            onSaved={async () => { await refresh(); setNotice('보고서를 올렸어요.'); setAdding(false); setFormKey((k) => k + 1) }}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}
      {notice && <p className="library-notice" role="status">{notice}</p>}
      {error && <p className="team-inline-error" role="alert">{error}</p>}

      {loading ? (
        <div className="team-state" aria-busy="true"><span className="team-spinner" />아카이브를 불러오는 중이에요...</div>
      ) : loadError ? (
        <div className="team-state team-state-error" role="alert">
          <strong>아카이브를 불러오지 못했어요.</strong>
          <span>{loadError}</span>
          <button type="button" className="outline-button" onClick={() => void load()}>다시 시도</button>
        </div>
      ) : reports.length === 0 ? (
        <div className="team-state"><strong>아직 올라온 보고서가 없어요.</strong></div>
      ) : (
        <>
          <div className="library-toolbar">
            <input type="search" aria-label="보고서 검색" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="제목, 팀, 제출자 검색" />
            {recommendations && (
              <div className="library-tabs" role="group" aria-label="정렬">
                {(Object.keys(SORT_LABELS) as Sort[]).map((key) => <button key={key} type="button" aria-pressed={sort === key} onClick={() => setSort(key)}>{SORT_LABELS[key]}</button>)}
              </div>
            )}
          </div>

          {filtered.length === 0 && <div className="team-state"><strong>‘{query.trim()}’에 맞는 보고서가 없어요.</strong></div>}
          {groups.map((group) => group.list.length > 0 && (
            <div key={group.title} className="archive-year">
              {group.title && <h2>{group.title}</h2>}
              <ul>
                {group.list.map((report) => {
                  const mine = team !== null && report.team_id === team.id
                  const recommendation = recommendations?.[report.id] ?? NONE
                  if (mine && editingId === report.id) {
                    return (
                      <li key={report.id} className="is-editing">
                        <ReportForm
                          teamId={team.id}
                          report={report}
                          onSaved={async (message) => { await refresh(); setNotice(message); setEditingId(null) }}
                          onCancel={() => setEditingId(null)}
                        />
                      </li>
                    )
                  }
                  return (
                    <li key={report.id}>
                      <div className="archive-item-main">
                        <button type="button" className="archive-title" onClick={() => void open(report)}>{report.title}</button>
                        {report.summary && <p>{report.summary}</p>}
                        <small>{[report.team_name || '팀 이름 없음', !group.title && `${report.report_year}년`, `${report.submitter_student_number} ${report.submitter_name}`].filter(Boolean).join(' · ')}</small>
                      </div>
                      <div className="archive-item-actions">
                        {mine && <button type="button" className="library-text-button" onClick={() => { setNotice(''); setEditingId(report.id) }}>수정</button>}
                        {!team && <button type="button" className="library-text-button is-danger" disabled={pendingId !== null} onClick={() => void removeAsTeacher(report)}>삭제</button>}
                        {recommendations && (
                          <button type="button" className="recommend-button" aria-pressed={recommendation.mine} disabled={pendingId === report.id} onClick={() => void toggleRecommend(report)}>
                            추천 <span>{recommendation.total}</span>
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  )
}

type ReportFormProps = {
  teamId: string
  /** 수정할 보고서. 새로 올릴 때는 null */
  report: FinalReport | null
  onSaved: (message: string) => Promise<void>
  onCancel: () => void
}

function ReportForm({ teamId, report, onSaved, onCancel }: ReportFormProps) {
  const [title, setTitle] = useState(report?.title ?? '')
  const [summary, setSummary] = useState(report?.summary ?? '')
  const [studentNumber, setStudentNumber] = useState(report?.submitter_student_number ?? '')
  const [submitterName, setSubmitterName] = useState(report?.submitter_name ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!picked) return
    const problem = checkPdf(picked)
    setError(problem ?? '')
    setFile(problem ? null : picked)
  }

  async function run(work: () => Promise<void>, message: string) {
    setSaving(true)
    setError('')
    try {
      await work()
      await onSaved(message)
    } catch (cause) {
      setError(finalReportError(cause))
      setConfirmDelete(false)
    } finally {
      setSaving(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) { setError('보고서 제목을 입력해 주세요.'); return }
    if (!studentNumber.trim() || !submitterName.trim()) { setError('제출자 학번과 이름을 모두 입력해 주세요.'); return }
    if (!report && !file) { setError('최종보고서 PDF 파일을 선택해 주세요.'); return }
    void run(() => saveFinalReport(teamId, report, { title, summary, submitterStudentNumber: studentNumber, submitterName, file }), '보고서를 수정했어요.')
  }

  return (
    <form className="archive-form" onSubmit={submit} noValidate>
      <label>
        보고서 제목
        <input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} disabled={saving} />
      </label>
      <label>
        한 줄 요약 (선택)
        <input maxLength={300} value={summary} onChange={(e) => setSummary(e.target.value)} disabled={saving} />
      </label>
      <div className="archive-form-row">
        <label>
          제출자 학번
          <input autoComplete="off" value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} disabled={saving} />
        </label>
        <label>
          제출자 이름
          <input autoComplete="name" value={submitterName} onChange={(e) => setSubmitterName(e.target.value)} disabled={saving} />
        </label>
      </div>
      <label className="file-drop">
        <strong>{file ? file.name : report ? 'PDF 교체하기' : 'PDF 고르기'}</strong>
        <span>{file ? `${(file.size / 1024 / 1024).toFixed(1)}MB` : report ? `지금 파일: ${report.file_name}` : `${FINAL_REPORT_MAX_MB}MB 이하`}</span>
        <input type="file" accept="application/pdf,.pdf" onChange={pickFile} disabled={saving} />
      </label>
      {error && <p className="team-inline-error" role="alert">{error}</p>}
      {report && confirmDelete ? (
        <div className="archive-confirm" role="group" aria-label="삭제 확인">
          <span>보고서와 PDF를 삭제할까요? 복구할 수 없어요.</span>
          <button type="button" className="library-text-button" onClick={() => setConfirmDelete(false)} disabled={saving}>취소</button>
          <button type="button" className="danger-button" onClick={() => void run(() => deleteFinalReport(report), '보고서를 삭제했어요.')} disabled={saving}>{saving ? '삭제하는 중...' : '삭제하기'}</button>
        </div>
      ) : (
        <div className="archive-actions">
          {report && <button type="button" className="library-text-button is-danger" onClick={() => setConfirmDelete(true)} disabled={saving}>삭제</button>}
          <button type="button" className="library-text-button" onClick={onCancel} disabled={saving}>{report ? '취소' : '접기'}</button>
          <button type="submit" className="primary-button" disabled={saving}>{saving ? '저장하는 중...' : report ? '저장' : '올리기'}</button>
        </div>
      )}
    </form>
  )
}
