// 갤러리 화면: 학생들이 남긴 사진·영상 기록을 보고 올립니다.
// 목록(기록 카드) → 카드를 누르면 상세(큰 사진·영상 + 아래 작은 그림 줄)
import { useCallback, useEffect, useMemo, useState } from 'react'
import { deleteGalleryRecord, fetchGalleryRecords, galleryError, signPaths, youtubeEmbed, youtubeThumb, type GalleryPhoto, type GalleryRecord, type GalleryVideo } from '../galleryApi'
import GalleryForm from './GalleryForm'

type Kind = 'photo' | 'video'
type KindFilter = 'all' | Kind
const KIND_LABELS: Record<KindFilter, string> = { all: '전체', photo: '사진', video: '영상' }

const countOf = (record: GalleryRecord, kind: Kind) => kind === 'photo' ? record.photos.length : record.videos.length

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
      setCovers(await signPaths(next.flatMap((r) => r.photos[0]?.thumbPath ? [r.photos[0].thumbPath] : [])))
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
            (['photo', 'video'] as const).map((section) => {
              if (kind !== 'all' && kind !== section) return null
              // 사진도 영상도 없는 기록은 잃어버리지 않도록 사진 쪽에 보여 줍니다.
              const list = filtered.filter((r) => countOf(r, section) > 0 || (section === 'photo' && r.videos.length === 0))
              return list.length > 0 && (
                <section key={section} className="gallery-section" aria-labelledby={`gallery-${section}`}>
                  <h2 id={`gallery-${section}`}>{KIND_LABELS[section]}</h2>
                  <ul className="gallery-grid">
                    {list.map((record) => (
                      <li key={record.id}>
                        <button type="button" onClick={() => openRecord(record)}>
                          {section === 'video' ? <VideoThumb video={record.videos[0]} /> : <PhotoThumb photo={record.photos[0]} urls={covers} />}
                          <span className="gallery-card-text">
                            <small>{record.year} · {record.teamName}</small>
                            <strong>{record.title}</strong>
                            <small>{KIND_LABELS[section]} {countOf(record, section)}</small>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })
          )}
        </>
      )}
    </section>
  )
}

function PhotoThumb({ photo, urls }: { photo?: GalleryPhoto; urls: Record<string, string> }) {
  const src = photo?.thumbPath ? urls[photo.thumbPath] : undefined
  return <span className="gallery-thumb">{src && <img src={src} alt="" loading="lazy" />}</span>
}

function VideoThumb({ video }: { video: GalleryVideo }) {
  return <span className="gallery-thumb"><img src={youtubeThumb(video.youtubeId)} alt="" loading="lazy" /><b aria-hidden="true">▶</b></span>
}

type DetailProps = { record: GalleryRecord; canEdit: boolean; onEdit: () => void; onDeleted: () => void }

function GalleryDetail({ record, canEdit, onEdit, onDeleted }: DetailProps) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  async function remove() {
    if (!window.confirm(`'${record.title}' 기록과 사진 ${record.photos.length}장을 삭제할까요?\n\n삭제하면 복구할 수 없습니다. 유튜브에 올린 영상은 지워지지 않습니다.`)) return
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

  return (
    <section className="gallery-screen">
      <header className="archive-head">
        <small className="gallery-meta">{record.year} · {record.teamName}</small>
        <h1>{record.title}</h1>
        {record.description && <p>{record.description}</p>}
        {canEdit && (
          <div className="gallery-owner-actions">
            <button type="button" className="outline-button" disabled={deleting} onClick={onEdit}>수정·추가</button>
            <button type="button" className="danger-button" disabled={deleting} onClick={() => void remove()}>{deleting ? '삭제하는 중...' : '기록 삭제'}</button>
          </div>
        )}
      </header>
      {error && <p className="team-inline-error" role="alert">{error}</p>}

      {record.photos.length === 0 && record.videos.length === 0 && <div className="team-state"><strong>이 기록에는 아직 사진이나 영상이 없어요.</strong></div>}
      {record.photos.length > 0 && <PhotoSection title={record.title} photos={record.photos} />}
      {record.videos.length > 0 && <VideoSection title={record.title} videos={record.videos} />}
    </section>
  )
}

function PhotoSection({ title, photos }: { title: string; photos: GalleryPhoto[] }) {
  const [index, setIndex] = useState(0)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const total = photos.length
  const photo = photos[index]

  const move = useCallback((step: number) => setIndex((i) => Math.min(Math.max(i + step, 0), total - 1)), [total])

  // 주소만 한꺼번에 만들고, 큰 사진은 화면에 보이는 한 장만 내려받습니다.
  useEffect(() => {
    let cancelled = false
    signPaths(photos.flatMap((p) => p.thumbPath ? [p.filePath, p.thumbPath] : [p.filePath]))
      .then((next) => { if (!cancelled) setUrls(next) })
      .catch((cause) => { if (!cancelled) setError(galleryError(cause)) })
    return () => { cancelled = true }
  }, [photos])

  // 키보드 ← → 로도 넘깁니다.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return
      if (event.key === 'ArrowLeft') move(-1)
      if (event.key === 'ArrowRight') move(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [move])

  return (
    <section className="gallery-section" aria-labelledby="gallery-detail-photos">
      <h2 id="gallery-detail-photos">사진 <span>{total}</span></h2>
      {error && <p className="team-inline-error" role="alert">{error}</p>}
      <figure className="gallery-stage">
        <img key={photo.id} src={urls[photo.filePath]} alt={photo.caption || `${title} ${index + 1}번 사진`} />
        <figcaption>
          <span>{photo.caption}</span>
          <span className="gallery-pager">
            <button type="button" aria-label="이전 사진" disabled={index === 0} onClick={() => move(-1)}>←</button>
            <span aria-live="polite">{index + 1} / {total}</span>
            <button type="button" aria-label="다음 사진" disabled={index === total - 1} onClick={() => move(1)}>→</button>
          </span>
        </figcaption>
      </figure>
      {total > 1 && (
        <div className="gallery-strip" role="group" aria-label="사진 고르기">
          {photos.map((p, i) => <button key={p.id} type="button" aria-label={`${i + 1}번 사진${p.caption && `: ${p.caption}`}`} aria-pressed={i === index} onClick={() => setIndex(i)}><PhotoThumb photo={p} urls={urls} /></button>)}
        </div>
      )}
    </section>
  )
}

function VideoSection({ title, videos }: { title: string; videos: GalleryVideo[] }) {
  const [start, setStart] = useState(0)

  return (
    <section className="gallery-section" aria-labelledby="gallery-detail-videos">
      <h2 id="gallery-detail-videos">영상 <span>{videos.length}</span></h2>
      {/* 유튜브는 어느 사이트에서 재생하는지(referrer) 알 수 없으면 재생을 막습니다. */}
      <iframe key={start} className="gallery-player" src={youtubeEmbed(videos, start)} title={`${title} 영상`} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      {videos.length > 1 && (
        <>
          <p className="team-inline-note">영상이 끝나면 다음 영상이 이어서 재생돼요. 아래에서 시작할 영상을 고를 수 있어요.</p>
          <div className="gallery-strip" role="group" aria-label="시작할 영상 고르기">
            {videos.map((video, i) => <button key={video.youtubeId} type="button" aria-label={`${i + 1}번 영상부터 보기`} aria-pressed={i === start} onClick={() => setStart(i)}><VideoThumb video={video} /></button>)}
          </div>
        </>
      )}
    </section>
  )
}
