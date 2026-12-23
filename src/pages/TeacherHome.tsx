import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Profile } from '../types'
import { closeExpiredAttendance } from './team/teamApi'
import ArchiveScreen from './team/screens/ArchiveScreen'
import GalleryScreen from './team/screens/GalleryScreen'
import './team/team.css'

type TeacherHomeProps = { profile: Profile; onSignOut: () => void; onRequestPasswordReset: () => Promise<void> }
type OpDay = { id: string; date: string; title: string }
type Attendance = { id: string; team_id: string; op_day_id: string | null; started_at: string; ended_at: string | null; end_reason: string | null }
type Journal = { id: string; team_id: string; journal_date: string; updated_at: string; file_path: string | null; file_name: string | null; submitter_student_number: string | null; submitter_name: string | null }
type Feedback = { id: string; content: string; created_at: string }
type Team = { id: string; name: string }
type Task = { id: string; op_day_id: string; title: string; sort_order: number }
type TaskCompletion = { team_id: string; task_id: string; completed_at: string }
type View = 'overview' | 'schedule' | 'attendance' | 'journals' | 'archive' | 'gallery'
type JournalListMode = 'recent' | 'team'

const dateFormatter = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })

function formatDate(value: string) { return dateFormatter.format(new Date(`${value}T00:00:00`)) }
function localDate() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()) }
function dateFromTimestamp(value: string) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date(value)) }

function relativeDay(value: string) {
  const today = new Date(`${localDate()}T00:00:00`).getTime()
  const target = new Date(`${value}T00:00:00`).getTime()
  const difference = Math.round((target - today) / 86_400_000)
  return difference === 0 ? '오늘' : difference === 1 ? '내일' : difference > 1 ? `${difference}일 후` : '지난 일정'
}

function daysSince(value: string) {
  const today = new Date(`${localDate()}T00:00:00`).getTime()
  const target = new Date(`${value}T00:00:00`).getTime()
  const difference = Math.round((today - target) / 86_400_000)
  return difference <= 0 ? '오늘' : `${difference}일 전`
}

function submitterLabel(journal: Journal) {
  const values = [journal.submitter_student_number?.trim(), journal.submitter_name?.trim()].filter(Boolean)
  return values.length > 0 ? `제출자: ${values.join(' · ')}` : '제출자 정보 없음'
}

export default function TeacherHome({ profile, onSignOut, onRequestPasswordReset }: TeacherHomeProps) {
  const [view, setView] = useState<View>('overview')
  const [opDays, setOpDays] = useState<OpDay[]>([])
  const [attendance, setAttendance] = useState<Attendance[]>([])
  const [journals, setJournals] = useState<Journal[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [taskCompletions, setTaskCompletions] = useState<TaskCompletion[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showScheduleForm, setShowScheduleForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [scheduleTitle, setScheduleTitle] = useState('')
  const [scheduleDate, setScheduleDate] = useState('')
  const [scheduleTasks, setScheduleTasks] = useState<string[]>([''])
  const [scheduleTaskIds, setScheduleTaskIds] = useState<Array<string | null>>([null])
  const [editingSchedule, setEditingSchedule] = useState<OpDay | null>(null)
  const [selectedJournal, setSelectedJournal] = useState<Journal | null>(null)
  const [journalListMode, setJournalListMode] = useState<JournalListMode>('recent')
  const [feedback, setFeedback] = useState<Feedback[]>([])
  const [feedbackText, setFeedbackText] = useState('')
  const [feedbackSaving, setFeedbackSaving] = useState(false)
  const [journalFileUrl, setJournalFileUrl] = useState('')
  const journalsRef = useRef<Journal[]>([])
  const historyPop = useRef(false)
  const viewRef = useRef<View>('overview')
  viewRef.current = view
  const historyInitialized = useRef(false)

  async function loadDashboard() {
    if (!supabase) return
    setLoading(true)
    setError('')
    await closeExpiredAttendance()
    const [opDaysResult, attendanceResult, journalsResult, teamsResult, tasksResult, taskCompletionsResult] = await Promise.all([
      supabase.from('op_days').select('id, date, title').order('date'),
      supabase.from('attendance').select('id, team_id, op_day_id, started_at, ended_at, end_reason').order('started_at', { ascending: false }),
      supabase.from('journals').select('id, team_id, journal_date, updated_at, file_path, file_name, submitter_student_number, submitter_name').order('journal_date', { ascending: false }),
      supabase.from('teams').select('id, name').order('name'),
      supabase.from('tasks').select('id, op_day_id, title, sort_order').order('sort_order'),
      supabase.from('task_completions').select('team_id, task_id, completed_at'),
    ])
    const firstError = [opDaysResult, attendanceResult, journalsResult, teamsResult, tasksResult, taskCompletionsResult].find((result) => result.error)?.error
    if (firstError) setError('대시보드 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')
    setOpDays((opDaysResult.data ?? []) as OpDay[])
    setAttendance((attendanceResult.data ?? []) as Attendance[])
    setJournals((journalsResult.data ?? []) as Journal[])
    setTeams((teamsResult.data ?? []) as Team[])
    setTasks((tasksResult.data ?? []) as Task[])
    setTaskCompletions((taskCompletionsResult.data ?? []) as TaskCompletion[])
    setLoading(false)
  }

  useEffect(() => { journalsRef.current = journals }, [journals])

  useEffect(() => { void loadDashboard() }, [])

  useEffect(() => {
    const currentState = window.history.state && typeof window.history.state === 'object' ? window.history.state : {}
    window.history.replaceState({ ...currentState, openPhysicsScreen: 'teacher-overview' }, '', window.location.href)
    historyInitialized.current = true

    function handleHistoryChange(event: PopStateEvent) {
      const screen = event.state?.openPhysicsScreen
      if (!screen || typeof screen !== 'string' || !screen.startsWith('teacher-')) return
      // 갤러리 안에서의 뒤로가기(상세 → 목록)는 GalleryScreen 이 처리합니다.
      if (screen === 'teacher-gallery' && viewRef.current === 'gallery') return
      historyPop.current = true
      if (screen === 'teacher-journal-detail') {
        setView('journals')
        setSelectedJournal(journalsRef.current.find((journal) => journal.id === event.state?.journalId) ?? null)
      } else {
        setSelectedJournal(null)
        setView(screen.replace('teacher-', '') as View)
      }
    }

    window.addEventListener('popstate', handleHistoryChange)
    return () => window.removeEventListener('popstate', handleHistoryChange)
  }, [])

  useEffect(() => {
    if (!historyInitialized.current) return
    if (historyPop.current) {
      historyPop.current = false
      return
    }
    const screen = selectedJournal ? 'teacher-journal-detail' : `teacher-${view}`
    const state = { ...window.history.state, openPhysicsScreen: screen, galleryRecordId: undefined, galleryForm: undefined, ...(selectedJournal ? { journalId: selectedJournal.id } : {}) }
    if (window.history.state?.openPhysicsScreen === screen && window.history.state?.journalId === selectedJournal?.id) return
    window.history.pushState(state, '', window.location.href)
  }, [selectedJournal, view])

  useEffect(() => {
    function handleBackShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key !== '[') return
      if (selectedJournal || view !== 'overview') {
        event.preventDefault()
        window.history.back()
      }
    }

    window.addEventListener('keydown', handleBackShortcut, true)
    return () => window.removeEventListener('keydown', handleBackShortcut, true)
  }, [selectedJournal, view])

  const teamNames = useMemo(() => new Map(teams.map((team) => [team.id, team.name])), [teams])
  const latestJournalByTeam = useMemo(() => journals.reduce<Map<string, Journal>>((latestByTeam, journal) => {
    const latest = latestByTeam.get(journal.team_id)
    if (!latest || journal.journal_date > latest.journal_date || (journal.journal_date === latest.journal_date && journal.updated_at > latest.updated_at)) {
      latestByTeam.set(journal.team_id, journal)
    }
    return latestByTeam
  }, new Map()), [journals])
  const completedTaskIdsByTeam = useMemo(() => taskCompletions.reduce<Map<string, Set<string>>>((map, completion) => {
    const completed = map.get(completion.team_id) ?? new Set<string>()
    completed.add(completion.task_id)
    map.set(completion.team_id, completed)
    return map
  }, new Map()), [taskCompletions])
  const upcomingDays = opDays.filter((day) => day.date >= localDate()).slice(0, 3)
  const todayOpDay = opDays.find((day) => day.date === localDate())
  const todayAttendance = attendance.filter((item) => dateFromTimestamp(item.started_at) === localDate())
  const completedToday = todayAttendance.filter((item) => item.ended_at).length
  const taskEditingLocked = Boolean(editingSchedule && (editingSchedule.date === localDate() || scheduleDate === localDate()))

  async function createSchedule(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !scheduleTitle.trim() || !scheduleDate) return
    setSaving(true)
    setError('')

    if (editingSchedule) {
      const { error: updateError } = await supabase.from('op_days').update({ title: scheduleTitle.trim(), date: scheduleDate }).eq('id', editingSchedule.id)
      setSaving(false)
      if (updateError) {
        setError(updateError.code === '23505' ? '해당 날짜에는 이미 OP 일정이 있어요.' : '일정을 수정하지 못했어요.')
        return
      }
      if (editingSchedule.date !== localDate() && scheduleDate !== localDate()) {
        const existingTasks = tasks.filter((task) => task.op_day_id === editingSchedule.id)
        const taskRows = scheduleTasks.map((title, index) => ({ id: scheduleTaskIds[index], title: title.trim(), sort_order: index })).filter((task) => task.title)
        const keptTaskIds = new Set(taskRows.flatMap((task) => task.id ? [task.id] : []))
        const removedTaskIds = existingTasks.filter((task) => !keptTaskIds.has(task.id)).map((task) => task.id)
        const taskOperations = [
          ...taskRows.filter((task) => task.id).map((task) => supabase!.from('tasks').update({ title: task.title, sort_order: task.sort_order }).eq('id', task.id as string)),
          ...(taskRows.some((task) => !task.id) ? [supabase!.from('tasks').insert(taskRows.filter((task) => !task.id).map((task) => ({ op_day_id: editingSchedule.id, title: task.title, sort_order: task.sort_order })))] : []),
          ...(removedTaskIds.length > 0 ? [supabase!.from('tasks').delete().in('id', removedTaskIds)] : []),
        ]
        const results = await Promise.all(taskOperations)
        if (results.some((result) => result.error)) setError('일정은 수정됐지만 일부 과제 저장에 실패했어요. 다시 확인해 주세요.')
      }
      setScheduleTitle(''); setScheduleDate(''); setScheduleTasks(['']); setScheduleTaskIds([null]); setEditingSchedule(null); setShowScheduleForm(false)
      await loadDashboard()
      return
    }

    const { data: opDay, error: insertError } = await supabase.from('op_days').insert({ title: scheduleTitle.trim(), date: scheduleDate }).select('id').single()
    if (insertError) {
      setSaving(false)
      setError(insertError.code === '23505' ? '해당 날짜에는 이미 OP 일정이 있어요.' : '일정을 저장하지 못했어요.')
      return
    }
    const taskRows = scheduleTasks.map((title, sortOrder) => ({ op_day_id: opDay.id, title: title.trim(), sort_order: sortOrder })).filter((task) => task.title)
    if (taskRows.length > 0) {
      const { error: taskError } = await supabase.from('tasks').insert(taskRows)
      if (taskError) setError('일정은 저장됐지만 과제 목록 저장에 실패했어요. 다시 시도해 주세요.')
    }
    setSaving(false)
    setScheduleTitle(''); setScheduleDate(''); setScheduleTasks(['']); setScheduleTaskIds([null]); setShowScheduleForm(false)
    await loadDashboard()
  }

  function openScheduleEditor(day: OpDay) {
    setEditingSchedule(day)
    setScheduleTitle(day.title)
    setScheduleDate(day.date)
    const dayTasks = tasks.filter((task) => task.op_day_id === day.id)
    setScheduleTasks(dayTasks.length > 0 ? dayTasks.map((task) => task.title) : [''])
    setScheduleTaskIds(dayTasks.length > 0 ? dayTasks.map((task) => task.id) : [null])
    setShowScheduleForm(true)
  }

  function closeScheduleForm() {
    setScheduleTitle('')
    setScheduleDate('')
    setScheduleTasks([''])
    setScheduleTaskIds([null])
    setEditingSchedule(null)
    setShowScheduleForm(false)
  }

  async function deleteSchedule(day: OpDay) {
    if (!supabase) return
    const shouldDelete = window.confirm(`'${day.title}' 일정을 삭제할까요?\n\n연결된 실험일지, 과제, 출결 기록도 함께 삭제될 수 있으며 복구할 수 없습니다.`)
    if (!shouldDelete) return
    setSaving(true)
    setError('')
    const { error: deleteError } = await supabase.from('op_days').delete().eq('id', day.id)
    setSaving(false)
    if (deleteError) {
      setError('일정을 삭제하지 못했어요. 권한이나 연결된 데이터를 확인해 주세요.')
      return
    }
    if (editingSchedule?.id === day.id) closeScheduleForm()
    await loadDashboard()
  }

  const navigation: Array<{ id: View; label: string }> = [
    { id: 'overview', label: '대시보드' }, { id: 'schedule', label: 'OP 일정' },
    { id: 'attendance', label: '출결 현황' }, { id: 'journals', label: '실험일지' },
    { id: 'archive', label: '최종보고서' }, { id: 'gallery', label: '갤러리' },
  ]

  const titleFor = (opDayId: string | null) => opDayId ? opDays.find((day) => day.id === opDayId)?.title ?? 'OP DAY' : '자율 탐구'

  async function openJournal(journal: Journal) {
    if (!supabase) return
    setSelectedJournal(journal)
    setJournalFileUrl('')
    setFeedbackText('')
    const { data, error: feedbackError } = await supabase.from('journal_feedback').select('id, content, created_at').eq('journal_id', journal.id).order('created_at')
    if (feedbackError) setError('피드백을 불러오지 못했어요.')
    setFeedback((data ?? []) as Feedback[])
    if (journal.file_path) {
      const { data: signed } = await supabase.storage.from('experiment-journals').createSignedUrl(journal.file_path, 60 * 30)
      setJournalFileUrl(signed?.signedUrl ?? '')
    }
  }

  async function saveFeedback(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !selectedJournal || !feedbackText.trim()) return
    setFeedbackSaving(true)
    const { error: feedbackError } = await supabase.from('journal_feedback').insert({ journal_id: selectedJournal.id, teacher_id: profile.id, content: feedbackText.trim() })
    setFeedbackSaving(false)
    if (feedbackError) { setError('피드백을 저장하지 못했어요.'); return }
    setFeedbackText('')
    await openJournal(selectedJournal)
  }

  return <main className="teacher-shell">
    <header className="teacher-topbar">
      <button className="wordmark" onClick={() => { setSelectedJournal(null); setView('overview') }} type="button" aria-label="Open Physics 홈으로">Open Physics</button>
      <div className="teacher-account"><span>{profile.display_name} 선생님</span><button onClick={() => void onRequestPasswordReset()} type="button">비밀번호 변경</button><button onClick={onSignOut} type="button">로그아웃</button></div>
    </header>
    <div className="teacher-layout">
      <aside className="teacher-sidebar" aria-label="교사 메뉴">
        <div className="teacher-profile-mark">OP</div>
        <nav>{navigation.map((item) => <button className={view === item.id ? 'active' : ''} key={item.id} onClick={() => { setSelectedJournal(null); setView(item.id) }} type="button">{item.label}</button>)}</nav>
        <p>OPEN PHYSICS<br />TEACHER SPACE</p>
      </aside>
      <section className="teacher-content">
        {error && <div className="teacher-notice" role="alert">{error}<button onClick={() => void loadDashboard()} type="button">다시 불러오기</button></div>}
        {view !== 'overview' && !selectedJournal && <button className="back-button" onClick={() => view === 'gallery' ? window.history.back() : setView('overview')} type="button">← 이전으로</button>}
        {view === 'overview' && <>
          <section className="teacher-heading"><p className="eyebrow">TEACHER DASHBOARD · 2026</p><h1>좋은 아침이에요,<br /><em>{profile.display_name}</em> 선생님.</h1><p>오늘의 Open Physics를 한눈에 확인하세요.</p></section>
          <section className="teacher-metrics" aria-label="오늘의 현황">
            <article><span>등록된 참여팀</span><strong>{loading ? '–' : teams.length}</strong><small>함께 탐구하는 팀</small></article>
            <article><span>오늘 출석 시작</span><strong>{loading ? '–' : todayAttendance.length}</strong><small>{todayOpDay ? `${todayOpDay.title} · 자율 탐구 포함` : '자율 탐구 포함'}</small></article>
            <article><span>오늘 출석 종료</span><strong>{loading ? '–' : completedToday}</strong><small>기록을 마친 팀</small></article>
            <article><span>작성된 실험일지</span><strong>{loading ? '–' : journals.length}</strong><small>전체 저장 기록</small></article>
          </section>
          <section className="teacher-panels">
            <article className="teacher-panel upcoming-panel"><div className="panel-title"><div><p>UPCOMING OP DAY</p><h2>다가오는 일정</h2></div><button className="text-button" onClick={() => setView('schedule')} type="button">전체 보기 →</button></div><div className="schedule-list">{loading ? <p className="empty-copy">일정을 불러오는 중이에요.</p> : upcomingDays.length === 0 ? <p className="empty-copy">아직 등록된 일정이 없어요.<br />첫 OP DAY를 만들어 보세요.</p> : upcomingDays.map((day) => <button className="schedule-row" key={day.id} onClick={() => setView('schedule')} type="button"><span className="date-badge"><b>{new Date(`${day.date}T00:00:00`).getDate()}</b><small>{new Date(`${day.date}T00:00:00`).toLocaleDateString('ko-KR', { month: 'short' })}</small></span><span><strong>{day.title}</strong><small>{formatDate(day.date)} · {relativeDay(day.date)}</small></span><i>→</i></button>)}</div></article>
            <article className="teacher-panel attendance-summary"><div className="panel-title"><div><p>LIVE ATTENDANCE</p><h2>오늘의 출결</h2></div><button className="text-button" onClick={() => setView('attendance')} type="button">상세 보기 →</button></div><div className="attendance-number"><strong>{todayAttendance.length}</strong><span>건의 출석 세션 시작</span></div><div className="attendance-progress"><span style={{ width: `${teams.length ? Math.min(100, (todayAttendance.length / teams.length) * 100) : 0}%` }} /></div><p className="attendance-caption">{completedToday}개 출석 세션이 오늘 종료됐어요.</p></article>
            <article className="teacher-panel journals-panel"><div className="panel-title"><div><p>JOURNAL INBOX</p><h2>최근 실험일지</h2></div><button className="text-button" onClick={() => setView('journals')} type="button">모두 보기 →</button></div><div className="journal-list">{loading ? <p className="empty-copy">일지를 불러오는 중이에요.</p> : journals.length === 0 ? <p className="empty-copy">아직 제출된 PDF가 없어요.</p> : journals.slice(0, 4).map((journal) => <div className="journal-row" key={journal.id}><div className="journal-row-copy"><div className="journal-row-heading"><strong>{teamNames.get(journal.team_id) ?? '참여팀'}</strong><small className="journal-row-submitter">{submitterLabel(journal)}</small></div><small className="journal-row-file">{formatDate(journal.journal_date)} · {journal.file_name ?? '기존 기록'}</small></div><button onClick={() => { setView('journals'); void openJournal(journal) }} type="button">보기</button></div>)}</div></article>
          </section>
        </>}
        {view === 'schedule' && <section className="management-view">
          <div className="management-heading"><div><p className="eyebrow">OP DAY PLANNER</p><h1>OP 일정 관리</h1><p>일정과 오늘의 과제를 함께 등록할 수 있어요.</p></div><button className="primary-button compact" onClick={() => showScheduleForm ? closeScheduleForm() : setShowScheduleForm(true)} type="button">{showScheduleForm ? '취소' : '+ 일정 추가'}</button></div>
          {showScheduleForm && <form className="schedule-form" onSubmit={createSchedule}>
            <label>일정 제목<input value={scheduleTitle} onChange={(event) => setScheduleTitle(event.target.value)} placeholder="예: 10월 OP DAY" required /></label>
            <label>날짜<input type="date" value={scheduleDate} onChange={(event) => setScheduleDate(event.target.value)} required /></label>
            {taskEditingLocked ? <p className="schedule-edit-note">오늘 일정의 과제는 진행 중인 팀에 영향을 주지 않도록 수정할 수 없어요.</p> : <fieldset className="schedule-tasks"><legend>오늘의 과제</legend>{scheduleTasks.map((task, index) => <div className="schedule-task-input" key={scheduleTaskIds[index] ?? `new-${index}`}><input value={task} onChange={(event) => setScheduleTasks((current) => current.map((value, currentIndex) => currentIndex === index ? event.target.value : value))} placeholder={`과제 ${index + 1} (예: 실험 보고서 작성)`} />{scheduleTasks.length > 1 && <button aria-label={`과제 ${index + 1} 삭제`} className="remove-task-button" onClick={() => { setScheduleTasks((current) => current.filter((_, currentIndex) => currentIndex !== index)); setScheduleTaskIds((current) => current.filter((_, currentIndex) => currentIndex !== index)) }} type="button">×</button>}</div>)}<button className="add-task-button" onClick={() => { setScheduleTasks((current) => [...current, '']); setScheduleTaskIds((current) => [...current, null]) }} type="button">+ 과제 추가</button></fieldset>}
            <button className="primary-button compact" disabled={saving} type="submit">{saving ? '저장 중...' : editingSchedule ? '일정 수정 저장' : '일정과 과제 저장'}</button>
          </form>}
          <div className="management-list">{opDays.length === 0 ? <p className="empty-copy">등록된 OP 일정이 없어요.</p> : opDays.map((day) => { const dayTasks = tasks.filter((task) => task.op_day_id === day.id); return <article className="schedule-management-row" key={day.id}><span>{formatDate(day.date)}</span><div><strong>{day.title}</strong><small>{relativeDay(day.date)}</small>{dayTasks.length > 0 && <ul className="task-preview-list">{dayTasks.map((task) => <li key={task.id}>{task.title}</li>)}</ul>}</div><div className="schedule-row-actions"><button className="schedule-edit-button" onClick={() => openScheduleEditor(day)} type="button">수정</button><button className="schedule-delete-button" disabled={saving} onClick={() => void deleteSchedule(day)} type="button">삭제</button></div></article> })}</div>
        </section>}
        {view === 'attendance' && <section className="management-view"><div className="management-heading"><div><p className="eyebrow">ATTENDANCE LOG</p><h1>팀별 출결 현황</h1><p>출석 시작·종료 기록, 종료 사유와 과제 수행 현황을 확인할 수 있어요.</p></div></div><div className="management-list">{attendance.length === 0 ? <p className="empty-copy">아직 출석 기록이 없어요.</p> : attendance.map((item) => { const dayTasks = item.op_day_id ? tasks.filter((task) => task.op_day_id === item.op_day_id) : []; const completedTaskIds = completedTaskIdsByTeam.get(item.team_id) ?? new Set<string>(); const completedTaskCount = dayTasks.filter((task) => completedTaskIds.has(task.id)).length; return <article className="attendance-management-row" key={item.id}><header className="attendance-record-header"><strong>{teamNames.get(item.team_id) ?? '참여팀'}</strong><span className={item.ended_at ? 'attendance-status complete' : 'attendance-status active'}>{item.ended_at ? '출석 종료' : '진행 중'}</span></header><dl className="attendance-detail-grid"><div><dt>일정</dt><dd>{titleFor(item.op_day_id)}</dd></div><div><dt>출석 시작</dt><dd>{new Date(item.started_at).toLocaleString('ko-KR')}</dd></div><div><dt>출석 종료</dt><dd>{item.ended_at ? new Date(item.ended_at).toLocaleString('ko-KR') : '–'}</dd></div><div><dt>종료 사유</dt><dd>{item.end_reason || '–'}</dd></div></dl>{item.op_day_id ? <section className="attendance-task-status"><b>과제 현황 <em>{completedTaskCount}/{dayTasks.length}</em></b>{dayTasks.length === 0 ? <p>등록된 과제가 없어요.</p> : <ul>{dayTasks.map((task) => <li className={completedTaskIds.has(task.id) ? 'completed' : ''} key={task.id}>{completedTaskIds.has(task.id) ? '✓' : '○'} {task.title}</li>)}</ul>}</section> : <p className="attendance-task-empty">자율 탐구 출석은 과제 확인 대상이 아니에요.</p>}</article> })}</div></section>}
        {view === 'archive' && <section className="management-view"><ArchiveScreen team={null} /></section>}
        {view === 'gallery' && <section className="management-view"><GalleryScreen team={null} /></section>}
        {view === 'journals' && <section className="management-view">
          <div className="management-heading"><div><p className="eyebrow">EXPERIMENT JOURNALS</p><h1>실험일지 관리</h1><p>팀이 제출한 PDF를 읽고 피드백을 남길 수 있어요.</p></div></div>
          {selectedJournal ? <div className="journal-review"><div className="journal-review-bar"><button className="text-button" onClick={() => setSelectedJournal(null)} type="button">← 목록으로</button>{journalFileUrl && <a className="outline-button" href={journalFileUrl} rel="noreferrer" target="_blank">PDF 새 창에서 열기</a>}</div><p className="journal-submitter-detail">{submitterLabel(selectedJournal)}</p>{journalFileUrl ? <iframe className="journal-pdf-preview" src={journalFileUrl} title={`${teamNames.get(selectedJournal.team_id) ?? '참여팀'} PDF 실험일지`} /> : <p className="empty-copy">이 기록은 이전 양식으로 저장되어 PDF가 없거나, PDF 주소를 불러오지 못했어요.</p>}<section className="feedback-box"><p className="eyebrow">TEACHER FEEDBACK</p><h2>교사 피드백</h2>{feedback.length === 0 ? <p className="empty-copy">아직 남긴 피드백이 없어요.</p> : feedback.map((item) => <article key={item.id}><p>{item.content}</p><small>{new Date(item.created_at).toLocaleString('ko-KR')}</small></article>)}<form onSubmit={saveFeedback}><label>새 피드백<textarea value={feedbackText} onChange={(event) => setFeedbackText(event.target.value)} placeholder="다음 실험을 위한 구체적인 피드백을 작성해 주세요." rows={4} /></label><button className="primary-button compact" disabled={feedbackSaving} type="submit">{feedbackSaving ? '저장 중...' : '피드백 저장'}</button></form></section></div> : <>
            <div aria-label="실험일지 보기 방식" className="journal-list-tabs" role="tablist">
              <button aria-selected={journalListMode === 'recent'} className={journalListMode === 'recent' ? 'active' : ''} onClick={() => setJournalListMode('recent')} role="tab" type="button">최근순 보기</button>
              <button aria-selected={journalListMode === 'team'} className={journalListMode === 'team' ? 'active' : ''} onClick={() => setJournalListMode('team')} role="tab" type="button">팀별 보기</button>
            </div>
            {journalListMode === 'recent' ? <div className="management-list">{journals.length === 0 ? <p className="empty-copy">아직 제출된 PDF가 없어요.</p> : journals.map((journal) => <button className="journal-management-row" key={journal.id} onClick={() => void openJournal(journal)} type="button"><span>{teamNames.get(journal.team_id) ?? '참여팀'}</span><div className="journal-management-summary"><div className="journal-management-primary"><strong>{journal.file_name ?? '기존 양식 기록'}</strong><small>저장: {new Date(journal.updated_at).toLocaleString('ko-KR')}</small></div><small className="journal-management-submitter">{submitterLabel(journal)}</small></div><i>→</i></button>)}</div> : <div className="team-journal-overview">{teams.length === 0 ? <p className="empty-copy">등록된 참여팀이 없어요.</p> : teams.map((team) => { const journal = latestJournalByTeam.get(team.id); return <button className="team-journal-overview-row" disabled={!journal} key={team.id} onClick={() => journal && void openJournal(journal)} type="button"><span className="team-journal-name">{team.name}</span><span className="team-journal-latest"><small>마지막 실험일지 제출</small><strong>{journal ? `${formatDate(journal.journal_date)} · ${daysSince(journal.journal_date)}` : '제출 기록 없음'}</strong>{journal && <em>{submitterLabel(journal)}</em>}</span>{journal && <i>→</i>}</button> })}</div>}
          </>}
        </section>}
      </section>
    </div>
  </main>
}
