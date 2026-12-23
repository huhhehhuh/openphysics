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

const MAX_DAYS = 5

export default function HomeScreen(props: Props) {
  const { teamName, today, loading, error, activeAttendance, submittedToday, journals, templates } = props
  const upcoming = props.opDays.filter((day) => day.date >= today)
  const todayDay = upcoming.find((day) => day.date === today)

  return (
    <>
      <h1 className="home-sr-only">{teamName} 팀 홈</h1>
      {error && <p className="team-inline-error" role="alert">{error}</p>}

      <div className="home-grid">
        <button type="button" className="home-card home-schedule" onClick={props.onOpenCalendar}>
          <Title>일정</Title>
          {upcoming.length === 0 ? <span className="home-note">{loading ? '불러오는 중' : '예정된 일정이 없어요'}</span> : (
            <span className="home-days">
              {upcoming.slice(0, MAX_DAYS).map((day) => (
                <span key={day.id} className={`home-day ${day.date === today ? 'is-today' : ''}`}>
                  <small>{day.date === today ? '오늘' : formatDay(day.date)}</small>
                  <span>{day.title}</span>
                </span>
              ))}
            </span>
          )}
        </button>

        <button type="button" className="home-card home-attendance" disabled={loading} onClick={props.onAttendance}>
          <Title>{activeAttendance ? '탐구 진행 중' : '출석 시작'}</Title>
          <span className="home-note">{loading ? '불러오는 중' : activeAttendance ? `${formatTime(activeAttendance.started_at)}부터` : todayDay ? todayDay.title : '자율 탐구'}</span>
        </button>

        <button type="button" className="home-card home-submit" onClick={props.onSubmitJournal}>
          <Title>실험일지 제출</Title>
          <span className="home-note">{submittedToday ? '오늘 제출 완료' : '오늘 아직 제출 전'}</span>
        </button>

        <section className="home-card home-journals" aria-labelledby="home-journals-title">
          <h2 id="home-journals-title">실험일지</h2>
          {journals.length === 0 ? <p className="home-note">{loading ? '불러오는 중' : '아직 제출한 일지가 없어요'}</p> : (
            <ul>
              {journals.map((journal) => (
                <li key={journal.id}>
                  <button type="button" title={`${journal.fileName}\n${journal.submitter}`} onClick={() => props.onOpenJournal(journal.id)}>
                    <span className="home-journal-date">{formatDay(journal.date)}</span>
                    {journal.feedback.map((item) => <span key={item.id} className="home-feedback">{item.author}: {item.content}</span>)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <button type="button" className="home-card home-archive" onClick={props.onOpenArchive}>
          <Title>아카이브</Title>
          <span className="home-note">최종보고서</span>
        </button>

        <button type="button" className="home-card home-gallery" onClick={props.onOpenGallery}>
          <Title>갤러리</Title>
          <span className="home-note">사진과 영상</span>
        </button>
      </div>

      <footer className="home-footer">
        <b>실험일지 양식</b>
        <ul>
          {templates.map((template) => (
            <li key={template.title} title={template.description}>
              <span>{template.title}</span>
              {template.downloads.map((file) => <a key={file.href} href={file.href} download={file.fileName} aria-label={`${template.title} ${file.label}`}>{file.label.replace(' 다운로드', '')}</a>)}
            </li>
          ))}
        </ul>
      </footer>
    </>
  )
}

function Title({ children }: { children: ReactNode }) {
  return <span className="home-title"><strong>{children}</strong><i aria-hidden="true">→</i></span>
}
