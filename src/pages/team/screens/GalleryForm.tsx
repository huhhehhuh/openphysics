// 갤러리 기록 올리기·수정 화면. 사진은 한 번에 여러 장 고르고, 영상은 유튜브 링크를 붙여넣습니다.
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  checkPhotoFile, deleteGalleryPhoto, fetchGalleryTeams, galleryError, saveGalleryRecord, saveGalleryVideos, signPaths,
  uploadGalleryPhoto, youtubeIdFrom, youtubeThumb, type GalleryPhoto, type GalleryRecord, type GalleryVideo,
} from '../galleryApi'

type Props = {
  /** 팀 화면이면 우리 팀, 교사 화면이면 null */
  team: { id: string; name: string } | null
  record: GalleryRecord | null
  onChanged: () => Promise<void>
  onDone: (recordId: string) => void
}

type Item = { key: string; file: File; status: 'ready' | 'uploading' | 'done' | 'error'; error?: string }

/** 휴대폰 메모리가 부족해지지 않도록 동시에 두 개씩만 올립니다. */
const PARALLEL = 2
const STATUS_LABELS: Record<Item['status'], string> = { ready: '대기', uploading: '올리는 중...', done: '완료', error: '실패' }

export default function GalleryForm({ team, record, onChanged, onDone }: Props) {
  const [recordId, setRecordId] = useState(record?.id ?? null)
  const [title, setTitle] = useState(record?.title ?? '')
  const [description, setDescription] = useState(record?.description ?? '')
  const [year, setYear] = useState(String(record?.year ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(new Date())))
  const [teamName, setTeamName] = useState(record?.teamName ?? team?.name ?? '')
  const [teams, setTeams] = useState<{ id: string; name: string }[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [videos, setVideos] = useState<GalleryVideo[]>(record?.videos ?? [])
  const [links, setLinks] = useState('')
  const [linkError, setLinkError] = useState('')
  const savedVideos = useRef<GalleryVideo[]>(record?.videos ?? [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    window.scrollTo({ top: 0 })
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!team) fetchGalleryTeams().then(setTeams).catch((cause) => setError(galleryError(cause)))
  }, [team])

  // 올리는 중에 탭을 닫으려 하면 브라우저가 한 번 물어봅니다.
  useEffect(() => {
    if (!busy) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  function addFiles(files: FileList | null) {
    const added = [...(files ?? [])].map<Item>((file) => {
      const problem = checkPhotoFile(file)
      return { key: crypto.randomUUID(), file, status: problem ? 'error' : 'ready', error: problem ?? undefined }
    })
    setItems((current) => [...current, ...added])
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    if (!busy) addFiles(event.dataTransfer.files)
  }

  const patch = (key: string, change: Partial<Item>) => setItems((current) => current.map((item) => item.key === key ? { ...item, ...change } : item))

  /** 입력 칸의 링크를 영상 목록에 넣습니다. 잘못된 링크가 있으면 칸에 남겨 두고 null 을 돌려줍니다. */
  function addLinks(): GalleryVideo[] | null {
    const next = [...videos]
    const wrong: string[] = []
    for (const link of links.split(/[\s,]+/).filter(Boolean)) {
      const youtubeId = youtubeIdFrom(link)
      if (!youtubeId) wrong.push(link)
      else if (!next.some((video) => video.youtubeId === youtubeId)) next.push({ youtubeId })
    }
    setVideos(next)
    setLinks(wrong.join('\n'))
    setLinkError(wrong.length > 0 ? '유튜브 영상 링크가 아닌 것이 있어요. 영상의 공유 버튼에서 복사한 링크를 넣어 주세요.' : '')
    return wrong.length > 0 ? null : next
  }

  function moveVideo(index: number, step: number) {
    setVideos((current) => {
      const next = [...current]
      ;[next[index], next[index + step]] = [next[index + step], next[index]]
      return next
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const yearNumber = Number(year)
    if (!title.trim()) { setError('제목을 입력해 주세요.'); return }
    if (!teamName.trim()) { setError('팀 이름을 입력해 주세요.'); return }
    if (!Number.isInteger(yearNumber) || yearNumber < 2000 || yearNumber > 2100) { setError('연도를 네 자리 숫자로 입력해 주세요.'); return }
    // '추가'를 누르지 않고 바로 저장해도 입력한 링크가 빠지지 않게 합니다.
    const nextVideos = addLinks()
    if (!nextVideos) { setError('영상 링크를 확인해 주세요.'); return }
    if (!recordId && nextVideos.length === 0 && !items.some((item) => !checkPhotoFile(item.file))) { setError('사진을 고르거나 영상 링크를 한 개 이상 넣어 주세요.'); return }

    setBusy(true)
    setError('')
    try {
      // 교사가 입력한 이름이 현재 팀과 같으면 그 팀의 기록으로 연결하고, 예전 팀이면 이름만 저장합니다.
      const keepsTeam = record !== null && teamName.trim() === record.teamName
      const teamId = team?.id ?? (keepsTeam ? record.teamId : teams.find((t) => t.name === teamName.trim())?.id ?? null)
      const id = await saveGalleryRecord(recordId, { teamId, teamName, year: yearNumber, title, description })
      if (mounted.current) setRecordId(id)

      savedVideos.current = await saveGalleryVideos(id, savedVideos.current, nextVideos)
      if (mounted.current) setVideos(savedVideos.current)

      const firstOrder = Math.max(-1, ...(record?.photos ?? []).map((m) => m.sortOrder)) + 1
      const queue = items.map((item, index) => ({ item, order: firstOrder + index })).filter(({ item }) => item.status !== 'done')
      let failed = 0
      const worker = async () => {
        // 화면을 나가면 남은 파일은 올리지 않습니다.
        for (let next = queue.shift(); next && mounted.current; next = queue.shift()) {
          const { item, order } = next
          patch(item.key, { status: 'uploading', error: undefined })
          try {
            await uploadGalleryPhoto(id, item.file, order)
            patch(item.key, { status: 'done' })
          } catch (cause) {
            failed += 1
            patch(item.key, { status: 'error', error: galleryError(cause) })
          }
        }
      }
      await Promise.all(Array.from({ length: PARALLEL }, worker))
      await onChanged()
      if (!mounted.current) return
      if (failed > 0) setError(`사진 ${failed}장을 올리지 못했어요. 나머지는 저장됐어요. 실패한 사진만 다시 올리거나 목록에서 빼 주세요.`)
      else onDone(id)
    } catch (cause) {
      if (mounted.current) setError(galleryError(cause))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  const doneCount = items.filter((item) => item.status === 'done').length
  const hasFailed = items.some((item) => item.status === 'error')

  return (
    <section className="gallery-screen gallery-form-screen">
      <header className="archive-head">
        <h1>{record ? '기록 수정' : '기록 올리기'}</h1>
        <p>한 실험의 사진과 영상을 함께 올려 주세요. 로그인한 모든 팀과 선생님이 볼 수 있어요.</p>
      </header>

      <form className="archive-form" onSubmit={submit} noValidate>
        <label>
          실험 제목
          <input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 진자의 주기 측정" disabled={busy} />
        </label>
        <div className="archive-form-row">
          <label>
            팀 이름
            <input maxLength={60} list="gallery-teams" value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="팀을 고르거나 예전 팀 이름 입력" disabled={busy || team !== null} />
            <datalist id="gallery-teams">{teams.map((t) => <option key={t.id} value={t.name} />)}</datalist>
          </label>
          <label>
            연도
            <input type="number" inputMode="numeric" min={2000} max={2100} value={year} onChange={(e) => setYear(e.target.value)} disabled={busy} />
          </label>
        </div>
        <label>
          설명 (선택)
          <textarea rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="어떤 실험이었는지 적어 주세요." disabled={busy} />
        </label>

        <section className="gallery-form-section" aria-labelledby="gallery-form-photos">
          <h2 id="gallery-form-photos">사진</h2>
          {record && record.photos.length > 0 && <SavedPhotos photos={record.photos} disabled={busy} onChanged={onChanged} />}
          <label className={`gallery-drop ${dragging ? 'is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}>
            <strong>{record ? '사진 추가하기' : '사진 고르기'}</strong>
            <span>여러 장을 한 번에 고르거나 여기로 끌어다 놓으세요. 용량은 자동으로 줄여요.</span>
            <input type="file" multiple accept="image/*" disabled={busy} onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          </label>
        {items.length > 0 && (
          <div className="gallery-queue">
            <p role="status"><b>{doneCount}/{items.length}</b> {busy ? '올리는 중이에요. 끝날 때까지 이 화면을 닫지 마세요.' : doneCount > 0 ? '올렸어요' : '선택함'}</p>
            <div className="team-progress" aria-hidden="true"><span style={{ width: `${(doneCount / items.length) * 100}%` }} /></div>
            <ul>
              {items.map((item) => (
                <li key={item.key} className={`is-${item.status}`}>
                  <span>{item.file.name}{item.error && <small>{item.error}</small>}</span>
                  <em>{STATUS_LABELS[item.status]}</em>
                  {!busy && item.status !== 'done' && <button type="button" aria-label={`${item.file.name} 빼기`} onClick={() => setItems((current) => current.filter((other) => other.key !== item.key))}>×</button>}
                </li>
              ))}
            </ul>
          </div>
        )}
        </section>

        <section className="gallery-form-section" aria-labelledby="gallery-form-videos">
          <h2 id="gallery-form-videos">영상</h2>
          <p>유튜브에 <b>일부 공개</b>로 올린 뒤 링크를 붙여넣어 주세요. 아래 순서대로 이어서 재생돼요. 비공개 영상은 재생되지 않아요.</p>
          {videos.length > 0 && (
            <ol className="gallery-video-list">
              {videos.map((video, index) => (
                <li key={video.youtubeId}>
                  <img src={youtubeThumb(video.youtubeId)} alt="" />
                  <a href={`https://youtu.be/${video.youtubeId}`} target="_blank" rel="noreferrer">{index + 1}번 영상</a>
                  <button type="button" aria-label={`${index + 1}번 영상 위로`} disabled={busy || index === 0} onClick={() => moveVideo(index, -1)}>↑</button>
                  <button type="button" aria-label={`${index + 1}번 영상 아래로`} disabled={busy || index === videos.length - 1} onClick={() => moveVideo(index, 1)}>↓</button>
                  <button type="button" aria-label={`${index + 1}번 영상 빼기`} disabled={busy} onClick={() => setVideos((current) => current.filter((other) => other !== video))}>×</button>
                </li>
              ))}
            </ol>
          )}
          <label>
            유튜브 링크
            <textarea rows={3} value={links} onChange={(e) => setLinks(e.target.value)} placeholder={'https://youtu.be/...\n여러 개면 한 줄에 하나씩'} disabled={busy} />
          </label>
          {linkError && <p className="team-inline-error" role="alert">{linkError}</p>}
          <button type="button" className="outline-button" disabled={busy || !links.trim()} onClick={() => addLinks()}>링크 추가</button>
        </section>

        {error && <p className="team-inline-error" role="alert">{error}</p>}
        <div className="archive-actions">
          <button type="button" className="outline-button" onClick={() => window.history.back()} disabled={busy}>취소</button>
          <button type="submit" className="primary-button" disabled={busy}>
            {busy ? '올리는 중...' : hasFailed && recordId ? '실패한 사진 다시 올리기' : record ? '저장하기' : '갤러리에 올리기'} <span>→</span>
          </button>
        </div>
      </form>
    </section>
  )
}

/** 이미 올라간 사진. 하나씩 삭제할 수 있습니다. */
function SavedPhotos({ photos, disabled, onChanged }: { photos: GalleryPhoto[]; disabled: boolean; onChanged: () => Promise<void> }) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    signPaths(photos.flatMap((m) => m.thumbPath ? [m.thumbPath] : []))
      .then((next) => { if (!cancelled) setUrls(next) })
      .catch((cause) => { if (!cancelled) setError(galleryError(cause)) })
    return () => { cancelled = true }
  }, [photos])

  async function remove(item: GalleryPhoto) {
    if (!window.confirm('이 사진을 삭제할까요? 삭제하면 복구할 수 없어요.')) return
    setDeletingId(item.id)
    setError('')
    try {
      await deleteGalleryPhoto(item)
      await onChanged()
    } catch (cause) {
      setError(galleryError(cause))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="gallery-saved">
      <h3>올라간 사진 <span>{photos.length}</span></h3>
      <ul>
        {photos.map((item, index) => (
          <li key={item.id}>
            <span className="gallery-thumb">
              {item.thumbPath && urls[item.thumbPath] && <img src={urls[item.thumbPath]} alt={item.caption || `${index + 1}번 사진`} loading="lazy" />}
            </span>
            <button type="button" className="danger-button" aria-label={`${index + 1}번 사진 삭제`} disabled={disabled || deletingId !== null} onClick={() => void remove(item)}>{deletingId === item.id ? '삭제 중...' : '삭제'}</button>
          </li>
        ))}
      </ul>
      {error && <p className="team-inline-error" role="alert">{error}</p>}
    </div>
  )
}
