// 최종보고서 아카이브 화면
// 위: 우리 팀의 최종보고서 올리기(여러 편 가능)·수정·삭제
// 아래: 모든 팀의 최종보고서를 연도별로 모아 보기·검색·열기
// 교사 화면에서는 team 없이 사용합니다: 올리기 카드 대신 모든 보고서에 삭제 버튼이 나옵니다.
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  checkPdf, deleteFinalReport, fetchFinalReports, finalReportError, FINAL_REPORT_MAX_MB,
  openFinalReportPdf, saveFinalReport, type FinalReport,
} from '../finalReportApi'
import { formatDateTime } from '../time'

type Props = { team: { id: string; name: string } | null }

export default function ArchiveScreen({ team }: Props) {
  const teamId = team?.id
  const [reports, setReports] = useState<FinalReport[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [openError, setOpenError] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  // 저장·삭제 완료 안내는 카드가 새로 그려져도 남도록 여기서 보관합니다.
  const [notice, setNotice] = useState('')
  const [adding, setAdding] = useState(false)

  const mine = reports.filter((r) => r.team_id === teamId)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      setReports(await fetchFinalReports())
    } catch (err) {
      setLoadError(finalReportError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  // 저장·삭제 뒤에는 로딩 화면 없이 목록만 바꿔서, 다른 보고서에 입력하던 내용이 사라지지 않게 합니다.
  const refresh = useCallback(async () => {
    try {
      setReports(await fetchFinalReports())
    } catch (err) {
      setLoadError(finalReportError(err))
    }
  }, [])

  async function open(report: FinalReport) {
    setOpenError('')
    try {
      await openFinalReportPdf(report)
    } catch (err) {
      setOpenError(finalReportError(err))
    }
  }

  // 교사 전용: 권한은 DB의 RLS가 최종 확인합니다.
  async function removeAsTeacher(report: FinalReport) {
    if (!window.confirm(`${report.team_name} 팀의 '${report.title}' 보고서와 PDF 파일을 삭제할까요?\n\n삭제하면 복구할 수 없습니다.`)) return
    setOpenError('')
    setDeletingId(report.id)
    try {
      await deleteFinalReport(report)
      setReports((current) => current.filter((item) => item.id !== report.id))
    } catch (err) {
      setOpenError(finalReportError(err))
    } finally {
      setDeletingId(null)
    }
  }

  // 검색: 제목·요약·팀 이름·제출자 이름에서 찾습니다.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return reports
    return reports.filter((r) => [r.title, r.summary, r.team_name, r.submitter_name].some((v) => v.toLowerCase().includes(q)))
  }, [reports, query])

  const byYear = useMemo(() => {
    const groups = new Map<number, FinalReport[]>()
    for (const r of filtered) groups.set(r.report_year, [...(groups.get(r.report_year) ?? []), r])
    return [...groups.entries()].sort((a, b) => b[0] - a[0])
  }, [filtered])

  return (
    <section className="archive-screen">
      <header className="archive-head">
        <h1>최종보고서 아카이브</h1>
        <p>{team ? '탐구를 마친 뒤 팀의 최종보고서를 PDF로 올려 주세요. 올린 보고서는 모든 팀과 선생님이 볼 수 있어요.' : '모든 팀이 올린 최종보고서를 연도별로 보고, 필요하면 삭제할 수 있어요.'}</p>
      </header>

      {loading ? (
        <div className="team-state" aria-busy="true"><span className="team-spinner" />아카이브를 불러오는 중이에요...</div>
      ) : loadError ? (
        <div className="team-state team-state-error" role="alert">
          <strong>아카이브를 불러오지 못했어요.</strong>
          <span>{loadError}</span>
          <button type="button" className="outline-button" onClick={() => void load()}>다시 시도</button>
        </div>
      ) : (
        <>
          {team && (
            <article className="archive-mine">
              <div className="archive-mine-head">
                <h2>{team.name} 팀의 최종보고서</h2>
                <span className={`archive-status ${mine.length > 0 ? 'is-done' : ''}`}>{mine.length > 0 ? `${mine.length}편 제출` : '아직 제출 전'}</span>
              </div>
              {notice && <p className="team-inline-note archive-saved" role="status">{notice}</p>}
              {mine.map((report) => <MyReport key={`${report.id} ${report.updated_at}`} teamId={team.id} report={report} setNotice={setNotice} onChanged={refresh} onOpen={open} />)}
              {adding || mine.length === 0 ? (
                <MyReport key="new" teamId={team.id} report={null} setNotice={setNotice} onChanged={async () => { await refresh(); setAdding(false) }} onOpen={open} onCancel={mine.length > 0 ? () => setAdding(false) : undefined} />
              ) : (
                <button type="button" className="primary-button archive-add" onClick={() => { setNotice(''); setAdding(true) }}>+ 보고서 더 올리기</button>
              )}
            </article>
          )}

          <section className="archive-list" aria-labelledby="archive-list-title">
            <div className="archive-list-head">
              <h2 id="archive-list-title">전체 최종보고서 <span>{reports.length}</span></h2>
              <label className="archive-search">
                <span className="sr-only">검색</span>
                <input id="archive-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="제목, 팀, 제출자로 찾기" />
              </label>
            </div>
            {openError && <p className="team-inline-error" role="alert">{openError}</p>}

            {reports.length === 0 ? (
              <div className="team-state"><strong>아직 올라온 최종보고서가 없어요.</strong><span>{team ? '첫 번째 보고서를 올려 보세요.' : '팀이 보고서를 올리면 여기에 나타나요.'}</span></div>
            ) : filtered.length === 0 ? (
              <div className="team-state"><strong>‘{query.trim()}’에 맞는 보고서가 없어요.</strong><span>다른 단어로 찾아보세요.</span></div>
            ) : (
              byYear.map(([groupYear, list]) => (
                <div key={groupYear} className="archive-year">
                  <h3>{groupYear}년 <small>{list.length}편</small></h3>
                  <ul>
                    {list.map((r) => (
                      <li key={r.id} className={r.team_id === teamId ? 'is-mine' : ''}>
                        <div className="archive-item-main">
                          <span className="archive-team">{r.team_name || '팀 이름 없음'}{r.team_id === teamId && <em>우리 팀</em>}</span>
                          <strong>{r.title}</strong>
                          {r.summary && <p>{r.summary}</p>}
                          <small>제출자 {r.submitter_student_number} {r.submitter_name} · {formatDateTime(r.updated_at)}</small>
                        </div>
                        <div className="archive-item-actions">
                          <button type="button" className="outline-button" onClick={() => void open(r)}>PDF 열기</button>
                          {!team && <button type="button" className="danger-button" disabled={deletingId !== null} onClick={() => void removeAsTeacher(r)}>{deletingId === r.id ? '삭제하는 중...' : '삭제'}</button>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </section>
        </>
      )}
    </section>
  )
}

type MyReportProps = {
  teamId: string
  report: FinalReport | null
  setNotice: (message: string) => void
  onChanged: () => Promise<void>
  onOpen: (report: FinalReport) => Promise<void>
  /** 새 보고서 입력을 그만둘 때 */
  onCancel?: () => void
}

/** 우리 팀 보고서 한 편. report 가 없으면 새로 올리는 입력 칸입니다. */
function MyReport({ teamId, report, setNotice, onChanged, onOpen, onCancel }: MyReportProps) {
  const [editing, setEditing] = useState(!report)
  const [title, setTitle] = useState(report?.title ?? '')
  const [summary, setSummary] = useState(report?.summary ?? '')
  const [studentNumber, setStudentNumber] = useState(report?.submitter_student_number ?? '')
  const [submitterName, setSubmitterName] = useState(report?.submitter_name ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null
    const problem = picked ? checkPdf(picked) : null
    setError(problem ?? '')
    setFile(problem ? null : picked)
    if (problem) setFileInputKey((k) => k + 1)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) { setError('보고서 제목을 입력해 주세요.'); return }
    if (!studentNumber.trim() || !submitterName.trim()) { setError('제출자 학번과 이름을 모두 입력해 주세요.'); return }
    if (!report && !file) { setError('최종보고서 PDF 파일을 선택해 주세요.'); return }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await saveFinalReport(teamId, report, { title, summary, submitterStudentNumber: studentNumber, submitterName, file })
      setNotice(report ? '최종보고서를 수정했어요.' : '최종보고서를 아카이브에 올렸어요.')
      await onChanged()
    } catch (err) {
      setError(finalReportError(err))
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!report) return
    setSaving(true)
    setError('')
    try {
      await deleteFinalReport(report)
      setNotice('최종보고서를 삭제했어요.')
      await onChanged()
    } catch (err) {
      setError(finalReportError(err))
      setSaving(false)
      setConfirmDelete(false)
    }
  }

  function cancelEdit() {
    setTitle(report?.title ?? '')
    setSummary(report?.summary ?? '')
    setStudentNumber(report?.submitter_student_number ?? '')
    setSubmitterName(report?.submitter_name ?? '')
    setFile(null)
    setFileInputKey((k) => k + 1)
    setError('')
    setEditing(false)
  }

  return (
    <div className="archive-mine-item">
      {report && !editing ? (
        <div className="archive-mine-view">
          <strong>{report.title}</strong>
          {report.summary && <p>{report.summary}</p>}
          <small>{report.report_year}년 · {report.file_name} · 제출자 {report.submitter_student_number} {report.submitter_name} · {formatDateTime(report.updated_at)}</small>
          {error && <p className="team-inline-error" role="alert">{error}</p>}
          {confirmDelete ? (
            <div className="archive-confirm" role="group" aria-label="삭제 확인">
              <span>최종보고서와 PDF 파일을 삭제할까요? 삭제하면 복구할 수 없어요.</span>
              <button type="button" className="danger-button" onClick={() => void remove()} disabled={saving}>{saving ? '삭제하는 중...' : '삭제하기'}</button>
              <button type="button" className="outline-button" onClick={() => setConfirmDelete(false)} disabled={saving}>취소</button>
            </div>
          ) : (
            <div className="archive-actions">
              <button type="button" className="outline-button" onClick={() => void onOpen(report)}>PDF 열기</button>
              <button type="button" className="outline-button" onClick={() => { setNotice(''); setEditing(true) }}>수정·PDF 교체</button>
              <button type="button" className="danger-button" onClick={() => setConfirmDelete(true)}>삭제</button>
            </div>
          )}
        </div>
      ) : (
        <form className="archive-form" onSubmit={submit} noValidate>
          <label>
            보고서 제목
            <input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 진자의 주기와 실 길이의 관계" disabled={saving} />
          </label>
          <label>
            한 줄 요약 (선택)
            <textarea rows={2} maxLength={300} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="다른 팀이 아카이브에서 보고 어떤 탐구인지 알 수 있게 적어 주세요." disabled={saving} />
          </label>
          <div className="archive-form-row">
            <label>
              제출자 학번
              <input autoComplete="off" value={studentNumber} onChange={(e) => setStudentNumber(e.target.value)} placeholder="예: 10101" disabled={saving} />
            </label>
            <label>
              제출자 이름
              <input autoComplete="name" value={submitterName} onChange={(e) => setSubmitterName(e.target.value)} placeholder="예: 홍길동" disabled={saving} />
            </label>
          </div>
          <label className="pdf-file-input">
            {report ? '새 PDF로 교체 (바꾸지 않으려면 비워 두세요)' : `최종보고서 PDF 선택 (PDF만, ${FINAL_REPORT_MAX_MB}MB 이하)`}
            <input key={fileInputKey} type="file" accept="application/pdf,.pdf" onChange={pickFile} disabled={saving} />
          </label>
          {file && <p className="team-inline-note">선택한 파일: <b>{file.name}</b> ({(file.size / 1024 / 1024).toFixed(1)}MB)</p>}
          {error && <p className="team-inline-error" role="alert">{error}</p>}
          <div className="archive-actions">
            {(report || onCancel) && <button type="button" className="outline-button" onClick={report ? cancelEdit : onCancel} disabled={saving}>취소</button>}
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? '올리는 중...' : report ? '수정 내용 저장' : '아카이브에 올리기'} <span>→</span>
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
