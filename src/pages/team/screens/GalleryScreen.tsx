// 갤러리 화면: 학생들이 남긴 사진·영상 기록을 보고 올립니다.
// 목록(기록 카드) → 카드를 누르면 상세(큰 사진·영상 + 아래 작은 그림 줄)
import { useCallback, useEffect, useMemo, useState } from 'react'
import { deleteGalleryRecord, fetchGalleryRecords, galleryError, signPaths, type GalleryMedia, type GalleryRecord } from '../galleryApi'
import GalleryForm from './GalleryForm'

type KindFilter = 'all' | 'photo' | 'video'
const KIND_LABELS: Record<KindFilter, string> = { all: '전체', photo: '사진', video: '영상' }

const countOf = (record: GalleryRecord, kind: GalleryMedia['kind']) => record.media.filter((m) => m.kind === kind).length

function countLabel(record: GalleryRecord) {
  const photos = countOf(record, 'photo')
  const videos = countOf(record, 'video')
  return [photos > 0 && `사진 ${photos}`, videos > 0 && `영상 ${videos}`].filter(Boolean).join(' · ')
}

/** 팀 화면이면 team 에 우리 팀, 교사 화면이면 null 을 넘깁니다. 교사는 모든 기록을 고칠 수 있습니다. */
type Props = { team: { id: string; name: string } | null }

export default function GalleryScreen({ team }: Props) {
  const [records, setRecords] = useState<GalleryRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [covers, setCovers] = useState<Record<string, string>>({})
  const [year, setYear] = useState<number | null>(null)
  const [kind, setKind] = useState<KindFilter>('all')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [form, setForm] = useState<'new' | 'edit' | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const next = await fetchGalleryRecords()
      setCovers(await signPaths(next.flatMap((r) => r.media[0]?.thumbPath ? [r.media[0].thumbPath] : [])))
      setRecords(next)
    } catch (cause) {
      setLoadError(galleryError(cause))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  // 홈을 아래로 내린 상태에서 열어도 갤러리는 맨 위부터 보여 줍니다.
  useEffect(() => { window.scrollTo({ top: 0 }) }, [])

  // 상세를 열 때 브라우저 기록을 한 칸 쌓아서, 뒤로가기를 누르면 홈이 아니라 목록으로 돌아옵니다.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      setOpenId(event.state?.galleryRecordId ?? null)
      setForm(event.state?.galleryForm ?? null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function openRecord(record: GalleryRecord) {
    window.history.pushState({ ...window.history.state, galleryRecordId: record.id }, '')
    setOpenId(record.id)
    window.scrollTo({ top: 0 })
  }

  function openForm(next: 'new' | 'edit') {
    window.history.pushState({ ...window.history.state, galleryForm: next }, '')
    setForm(next)
  }

  function finishForm(recordId: string) {
    if (form === 'edit') { window.history.back(); return }
    // 새 기록은 뒤로가기를 눌렀을 때 입력 화면이 아니라 목록으로 돌아가도록 현재 기록을 바꿔치기합니다.
    window.history.replaceState({ ...window.history.state, galleryForm: undefined, galleryRecordId: recordId }, '')
    setForm(null)
    setOpenId(recordId)
    window.scrollTo({ top: 0 })
  }

  const years = useMemo(() => [...new Set(records.map((r) => r.year))].sort((a, b) => b - a), [records])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return records
      .filter((r) => (year === null || r.year === year)
        && (kind === 'all' || countOf(r, kind) > 0)
        && (!q || [r.title, r.teamName, r.description].some((v) => v.toLowerCase().includes(q))))
      .sort((a, b) => b.year - a.year)
  }, [records, year, kind, query])

  const opened = records.find((r) => r.id === openId)
  if (form === 'new') return <GalleryForm key="new" team={team} record={null} onChanged={load} onDone={finishForm} />
  if (form === 'edit' && opened) return <GalleryForm key={opened.id} team={team} record={opened} onChanged={load} onDone={finishForm} />
  if (opened) {
    const canEdit = team === null || opened.teamId === team.id
    return <GalleryDetail key={opened.id} record={opened} canEdit={canEdit} onEdit={() => openForm('edit')} onDeleted={() => { setRecords((current) => current.filter((r) => r.id !== opened.id)); window.history.back() }} />
  }

  return (
    <section className="gallery-screen">
      <header className="archive-head">
        <h1>갤러리</h1>
        <p>학생들이 실험하며 남긴 사진과 영상이에요.</p>
        <button type="button" className="primary-button gallery-add" onClick={() => openForm('new')}>+ 사진·영상 올리기</button>
      </header>

      {loading ? (
        <div className="team-state" aria-busy="true"><span className="team-spinner" />갤러리를 불러오는 중이에요...</div>
      ) : loadError ? (
        <div className="team-state team-state-error" role="alert">
          <strong>갤러리를 불러오지 못했어요.</strong>
          <span>{loadError}</span>
          <button type="button" className="outline-button" onClick={() => void load()}>다시 시도</button>
        </div>
      ) : records.length === 0 ? (
        <div className="team-state"><strong>아직 올라온 기록이 없어요.</strong><span>첫 번째 사진을 올려 보세요.</span></div>
      ) : (
        <>
          <div className="gallery-filters">
            <div className="gallery-chips" role="group" aria-label="연도">
              <button type="button" aria-pressed={year === null} onClick={() => setYear(null)}>모든 연도</button>
              {years.map((y) => <button key={y} type="button" aria-pressed={year === y} onClick={() => setYear(y)}>{y}</button>)}
            </div>
            <div className="gallery-chips" role="group" aria-label="종류">
              {(Object.keys(KIND_LABELS) as KindFilter[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND_LABELS[k]}</button>)}
            </div>
            <input id="gallery-search" type="search" aria-label="갤러리 검색" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="실험, 팀 이름으로 찾기" />
          </div>

          {filtered.length === 0 ? (
            <div className="team-state"><strong>조건에 맞는 기록이 없어요.</strong><span>연도나 종류를 바꾸거나 다른 단어로 찾아보세요.</span></div>
          ) : (
            <ul className="gallery-grid">
              {filtered.map((record) => (
                <li key={record.id}>
                  <button type="button" onClick={() => openRecord(record)}>
                    <Thumb media={record.media[0]} urls={covers} />
                    <span className="gallery-card-text">
                      <small>{record.year} · {record.teamName}</small>
                      <strong>{record.title}</strong>
                      <small>{countLabel(record)}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

/** 목록과 작은 그림 줄에 쓰는 그림. 영상이면 ▶ 표시가 붙습니다. */
function Thumb({ media, urls }: { media?: GalleryMedia; urls: Record<string, string> }) {
  const src = media?.thumbPath ? urls[media.thumbPath] : undefined
  return (
    <span className="gallery-thumb">
      {src && <img src={src} alt="" loading="lazy" />}
      {media?.kind === 'video' && <b aria-hidden="true">▶</b>}
    </span>
  )
}

type DetailProps = { record: GalleryRecord; canEdit: boolean; onEdit: () => void; onDeleted: () => void }

function GalleryDetail({ record, canEdit, onEdit, onDeleted }: DetailProps) {
  const [index, setIndex] = useState(0)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const total = record.media.length
  const media = record.media[index]

  const move = useCallback((step: number) => setIndex((i) => Math.min(Math.max(i + step, 0), total - 1)), [total])

  // 주소만 한꺼번에 만들고, 큰 사진은 화면에 보이는 한 장만 내려받습니다.
  useEffect(() => {
    let cancelled = false
    signPaths(record.media.flatMap((m) => m.thumbPath ? [m.filePath, m.thumbPath] : [m.filePath]))
      .then((next) => { if (!cancelled) setUrls(next) })
      .catch((cause) => { if (!cancelled) setError(galleryError(cause)) })
    return () => { cancelled = true }
  }, [record])

  async function remove() {
    if (!window.confirm(`'${record.title}' 기록과 사진·영상 ${total}개를 모두 삭제할까요?\n\n삭제하면 복구할 수 없습니다.`)) return
    setDeleting(true)
    setError('')
    try {
      await deleteGalleryRecord(record)
      onDeleted()
    } catch (cause) {
      setError(galleryError(cause))
      setDeleting(false)
    }
  }

  // 키보드 ← → 로도 넘깁니다. 영상 조작 중에는 영상의 되감기 키와 겹치지 않게 건너뜁니다.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey || event.target instanceof HTMLVideoElement) return
      if (event.key === 'ArrowLeft') move(-1)
      if (event.key === 'ArrowRight') move(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [move])

  return (
    <section className="gallery-screen">
      <header className="archive-head">
        <small className="gallery-meta">{record.year} · {record.teamName}</small>
        <h1>{record.title}</h1>
        {record.description && <p>{record.description}</p>}
        {canEdit && (
          <div className="gallery-owner-actions">
            <button type="button" className="outline-button" disabled={deleting} onClick={onEdit}>수정·사진 추가</button>
            <button type="button" className="danger-button" disabled={deleting} onClick={() => void remove()}>{deleting ? '삭제하는 중...' : '기록 삭제'}</button>
          </div>
        )}
      </header>
      {error && <p className="team-inline-error" role="alert">{error}</p>}

      {!media ? (
        <div className="team-state"><strong>이 기록에는 아직 사진이나 영상이 없어요.</strong></div>
      ) : (
        <>
          <figure className="gallery-stage">
            {media.kind === 'video'
              ? <video key={media.id} src={urls[media.filePath]} controls playsInline preload="metadata" />
              : <img key={media.id} src={urls[media.filePath]} alt={media.caption || `${record.title} ${index + 1}번 사진`} />}
            <figcaption>
              <span>{media.caption}</span>
              <span className="gallery-pager">
                <button type="button" aria-label="이전" disabled={index === 0} onClick={() => move(-1)}>←</button>
                <span aria-live="polite">{index + 1} / {total}</span>
                <button type="button" aria-label="다음" disabled={index === total - 1} onClick={() => move(1)}>→</button>
              </span>
            </figcaption>
          </figure>
          {total > 1 && (
            <div className="gallery-strip" role="group" aria-label="사진과 영상 고르기">
              {record.media.map((m, i) => (
                <button key={m.id} type="button" aria-label={`${i + 1}번 ${KIND_LABELS[m.kind]}${m.caption && `: ${m.caption}`}`} aria-pressed={i === index} onClick={() => setIndex(i)}><Thumb media={m} urls={urls} /></button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
