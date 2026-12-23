// 팀 홈 화면. 인사말, 버튼 네 개, 일정·실험일지를 스크롤 없이 한 화면에 배치합니다.
// 일정과 실험일지처럼 길어질 수 있는 내용은 카드 안에서만 스크롤합니다.
import type { ReactNode } from 'react'
import { LineIcon, Picture, type PictureName } from '../HomeIcons'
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
      <header className="home-greeting">
        <div>
          <h1><b>{teamName.endsWith('팀') ? teamName : `${teamName} 팀`}</b>,<br />오늘도 연구를 시작해 볼까요?</h1>
          <p>기록은 작은 관찰에서 시작됩니다.</p>
        </div>
        <img src="/home-researcher.webp" alt="" width={1074} height={644} />
      </header>
      {error && <p className="team-inline-error" role="alert">{error}</p>}

      <div className="home-actions">
        <Action className="home-attendance" title={activeAttendance ? '탐구 진행 중' : '출석 시작'} picture="stopwatch" disabled={loading} onClick={props.onAttendance}>
          <span className="home-pill">{loading ? '불러오는 중' : activeAttendance ? `${formatTime(activeAttendance.started_at)}부터` : todayDay ? todayDay.title : '자율 탐구'}</span>
          <span className="home-go">{activeAttendance ? '이어서 보기' : '출석하기'} <LineIcon name="arrow" /></span>
        </Action>
        <Action className="home-submit" title="실험일지 제출" picture="report" onClick={props.onSubmitJournal}>
          {!loading && <span className={`home-pill home-pill-end ${submittedToday ? 'is-done' : 'is-waiting'}`}>{submittedToday ? '오늘 제출 완료' : '오늘 아직 제출 전'}</span>}
        </Action>
        <Action className="home-archive" title="아카이브" picture="trophy" onClick={props.onOpenArchive}>
          <span className="home-note">최종보고서</span>
        </Action>
        <Action className="home-gallery" title="갤러리" picture="gallery" onClick={props.onOpenGallery} />
      </div>

      <div className="home-panels">
        <button type="button" className="home-card home-panel home-schedule" onClick={props.onOpenCalendar}>
          <span className="home-panel-title"><LineIcon name="calendar" /><strong>일정</strong><LineIcon name="arrow" /></span>
          {upcoming.length === 0 ? <span className="home-empty"><Picture name="emptyCalendar" />{loading ? '불러오는 중' : '예정된 일정이 없어요'}</span> : (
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

        <section className="home-card home-panel home-journals" aria-labelledby="home-journals-title">
          <h2 id="home-journals-title" className="home-panel-title"><LineIcon name="journal" />제출한 실험일지</h2>
          {journals.length === 0 ? <p className="home-empty">{loading ? '불러오는 중' : '아직 제출한 일지가 없어요'}</p> : (
            <ul>
              {journals.map((journal) => (
                <li key={journal.id}>
                  <button type="button" title={`${journal.fileName}\n${journal.submitter}`} onClick={() => props.onOpenJournal(journal.id)}>
                    <span className="home-journal-date">{formatDay(journal.date)}</span>
                    <span className="home-pill is-done"><LineIcon name="check" />제출 완료</span>
                    {journal.feedback.map((item) => <span key={item.id} className="home-feedback">{item.author}: {item.content}</span>)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <footer className="home-footer">
        <b><LineIcon name="download" />실험일지 양식</b>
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

type ActionProps = { className: string; title: string; picture: PictureName; disabled?: boolean; onClick: () => void; children?: ReactNode }

function Action({ className, title, picture, disabled, onClick, children }: ActionProps) {
  return (
    <button type="button" className={`home-card home-action ${className}`} disabled={disabled} onClick={onClick}>
      <strong>{title}</strong>
      {children}
      <Picture name={picture} />
    </button>
  )
}
