// 팀 홈 화면. 컴퓨터에서는 스크롤 없이 한 화면에 모든 메뉴가 보이도록 배치합니다.
// 일정과 실험일지처럼 길어질 수 있는 내용은 카드 안에서만 스크롤합니다.
import type { ReactNode } from 'react'
import type { Attendance, OpDay } from '../teamApi'
import { formatDay, formatTime } from '../time'

export type HomeJournal = {
  id: string
  date: string
  fileName: string
  submitter: string
  feedback: { id: string; author: string; content: string }[]
}

export type JournalTemplate = {
  title: string
  description: string
  downloads: readonly { label: string; href: string; fileName: string }[]
}

type Props = {
  teamName: string
  today: string
  loading: boolean
  error: string
  opDays: OpDay[]
  activeAttendance: Attendance | null
  submittedToday: boolean
  journals: HomeJournal[]
  templates: readonly JournalTemplate[]
  onOpenCalendar: () => void
  onAttendance: () => void
  onSubmitJournal: () => void
  onOpenJournal: (id: string) => void
  onOpenArchive: () => void
  onOpenGallery: () => void
}

const MAX_DAYS = 4

export default function HomeScreen(props: Props) {
  const { teamName, today, loading, error, activeAttendance, submittedToday, journals, templates } = props
  const upcoming = props.opDays.filter((day) => day.date >= today)
  const todayDay = upcoming.find((day) => day.date === today)

  return (
    <>
      <h1 className="home-greeting"><b>{teamName}</b> 팀, 오늘도 탐구해 볼까요?</h1>
      {error && <p className="team-inline-error" role="alert">{error}</p>}

      <div className="home-grid">
        <button type="button" className="home-card home-schedule" onClick={props.onOpenCalendar}>
          <strong>일정</strong>
          {loading ? <span className="home-note">일정을 불러오는 중이에요.</span>
            : upcoming.length === 0 ? <span className="home-note">예정된 일정이 없어요.</span>
              : (
                <span className="home-days">
                  {upcoming.slice(0, MAX_DAYS).map((day) => (
                    <span key={day.id} className={`home-day ${day.date === today ? 'is-today' : ''}`}>
                      <span className="home-date"><b>{Number(day.date.slice(8))}</b>{Number(day.date.slice(5, 7))}월</span>
                      <span className="home-day-text"><b>{day.title}</b><small>{day.date === today ? '오늘' : formatDay(day.date)}</small></span>
                    </span>
                  ))}
                </span>
              )}
          <Go>달력 보기</Go>
        </button>

        <button type="button" className="home-card home-attendance" onClick={props.onAttendance}>
          <strong>{activeAttendance ? '탐구 진행 중' : '오늘 출석 시작'}</strong>
          <span className="home-note">{activeAttendance ? `${formatTime(activeAttendance.started_at)}에 시작했어요.` : todayDay ? todayDay.title : '자율 탐구로 시작해요.'}</span>
          <Go>{activeAttendance ? '진행 기록 이어보기' : '시작하기'}</Go>
        </button>

        <button type="button" className="home-card home-submit" onClick={props.onSubmitJournal}>
          <strong>실험일지 제출</strong>
          <span className="home-note">{submittedToday ? '오늘 일지를 제출했어요.' : '오늘의 실험일지를 PDF로 올려 주세요.'}</span>
          <Go>{submittedToday ? '확인·교체하기' : 'PDF 올리기'}</Go>
        </button>

        <section className="home-card home-journals" aria-labelledby="home-journals-title">
          <h2 id="home-journals-title">제출한 실험일지 {journals.length > 0 && <span>{journals.length}</span>}</h2>
          {journals.length === 0 ? <p className="home-note">{loading ? '실험일지를 불러오는 중이에요.' : '아직 제출한 실험일지가 없어요.'}</p> : (
            <ul>
              {journals.map((journal) => (
                <li key={journal.id}>
                  <button type="button" onClick={() => props.onOpenJournal(journal.id)}>
                    <b>{formatDay(journal.date)}</b>
                    <span className="home-file">{journal.fileName}</span>
                    <small>{journal.submitter}</small>
                    {journal.feedback.map((item) => <span key={item.id} className="home-feedback"><b>{item.author}</b> {item.content}</span>)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <button type="button" className="home-card home-archive" onClick={props.onOpenArchive}>
          <strong>아카이브</strong>
          <span className="home-note">모든 팀의 최종보고서</span>
          <Go>보고서 보기</Go>
        </button>

        <button type="button" className="home-card home-gallery" onClick={props.onOpenGallery}>
          <strong>갤러리</strong>
          <span className="home-note">실험 사진과 영상</span>
          <Go>사진·영상 보기</Go>
        </button>
      </div>

      <footer className="home-footer">
        <p><b>실험일지 양식</b><span>작성한 뒤 PDF로 바꿔서 제출해 주세요.</span></p>
        <ul>
          {templates.map((template) => (
            <li key={template.title} title={template.description}>
              <b>{template.title}</b>
              {template.downloads.map((file) => <a key={file.href} href={file.href} download={file.fileName} aria-label={`${template.title} ${file.label}`}>{file.label.replace(' 다운로드', '')} ↓</a>)}
            </li>
          ))}
        </ul>
      </footer>
    </>
  )
}

function Go({ children }: { children: ReactNode }) {
  return <span className="home-go">{children}<i aria-hidden="true">→</i></span>
}
