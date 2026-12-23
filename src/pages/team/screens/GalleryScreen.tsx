// 갤러리 화면: 이전 학생들이 남긴 사진·영상 기록을 봅니다.
// 목록(기록 카드) → 카드를 누르면 상세(큰 사진·영상 + 아래 작은 그림 줄)
import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchGalleryRecords, type GalleryMedia, type GalleryRecord } from '../galleryApi'

type KindFilter = 'all' | 'photo' | 'video'
const KIND_LABELS: Record<KindFilter, string> = { all: '전체', photo: '사진', video: '영상' }

const countOf = (record: GalleryRecord, kind: GalleryMedia['kind']) => record.media.filter((m) => m.kind === kind).length

function countLabel(record: GalleryRecord) {
  const photos = countOf(record, 'photo')
  const videos = countOf(record, 'video')
  return [photos > 0 && `사진 ${photos}`, videos > 0 && `영상 ${videos}`].filter(Boolean).join(' · ')
}

export default function GalleryScreen() {
  const [records, setRecords] = useState<GalleryRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [year, setYear] = useState<number | null>(null)
  const [kind, setKind] = useState<KindFilter>('all')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(false)
    try {
      setRecords(await fetchGalleryRecords())
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  // 홈을 아래로 내린 상태에서 열어도 갤러리는 맨 위부터 보여 줍니다.
  useEffect(() => { window.scrollTo({ top: 0 }) }, [])

  // 상세를 열 때 브라우저 기록을 한 칸 쌓아서, 뒤로가기를 누르면 홈이 아니라 목록으로 돌아옵니다.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => setOpenId(event.state?.galleryRecordId ?? null)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function openRecord(record: GalleryRecord) {
    window.history.pushState({ ...window.history.state, galleryRecordId: record.id }, '')
    setOpenId(record.id)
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
  if (opened) return <GalleryDetail key={opened.id} record={opened} />

  return (
    <section className="gallery-screen">
      <header className="archive-head">
        <h1>갤러리</h1>
        <p>이전 학생들이 실험하며 남긴 사진과 영상이에요.</p>
      </header>

      {loading ? (
        <div className="team-state" aria-busy="true"><span className="team-spinner" />갤러리를 불러오는 중이에요...</div>
      ) : loadError ? (
        <div className="team-state team-state-error" role="alert">
          <strong>갤러리를 불러오지 못했어요.</strong>
          <span>인터넷 연결을 확인한 뒤 다시 시도해 주세요.</span>
          <button type="button" className="outline-button" onClick={() => void load()}>다시 시도</button>
        </div>
      ) : records.length === 0 ? (
        <div className="team-state"><strong>아직 올라온 기록이 없어요.</strong><span>사진과 영상이 등록되면 여기에 보여요.</span></div>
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
                    <Thumb media={record.media[0]} />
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
function Thumb({ media }: { media?: GalleryMedia }) {
  const src = media?.thumbUrl ?? (media?.kind === 'photo' ? media.url : undefined)
  return (
    <span className="gallery-thumb">
      {src && <img src={src} alt="" loading="lazy" />}
      {media?.kind === 'video' && <b aria-hidden="true">▶</b>}
    </span>
  )
}

function GalleryDetail({ record }: { record: GalleryRecord }) {
  const [index, setIndex] = useState(0)
  const total = record.media.length
  const media = record.media[index]

  const move = useCallback((step: number) => setIndex((i) => Math.min(Math.max(i + step, 0), total - 1)), [total])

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
      </header>

      {!media ? (
        <div className="team-state"><strong>이 기록에는 아직 사진이나 영상이 없어요.</strong></div>
      ) : (
        <>
          <figure className="gallery-stage">
            {media.kind === 'video'
              ? <video key={media.id} src={media.url} poster={media.thumbUrl} controls playsInline preload="metadata" />
              : <img key={media.id} src={media.url} alt={media.caption} />}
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
                <button key={m.id} type="button" aria-label={`${i + 1}번 ${KIND_LABELS[m.kind]}: ${m.caption}`} aria-pressed={i === index} onClick={() => setIndex(i)}><Thumb media={m} /></button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
