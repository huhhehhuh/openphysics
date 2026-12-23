// 갤러리 기록 올리기·수정 화면. 사진과 영상을 한 번에 여러 개 고를 수 있습니다.
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  checkGalleryFile, deleteGalleryMedia, fetchGalleryTeams, galleryError, saveGalleryRecord, signPaths, uploadGalleryFile,
  VIDEO_MAX_MB, type GalleryMedia, type GalleryRecord,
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
      const problem = checkGalleryFile(file)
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

  async function submit(event: FormEvent) {
    event.preventDefault()
    const yearNumber = Number(year)
    if (!title.trim()) { setError('제목을 입력해 주세요.'); return }
    if (!teamName.trim()) { setError('팀 이름을 입력해 주세요.'); return }
    if (!Number.isInteger(yearNumber) || yearNumber < 2000 || yearNumber > 2100) { setError('연도를 네 자리 숫자로 입력해 주세요.'); return }
    if (!recordId && !items.some((item) => !checkGalleryFile(item.file))) { setError('올릴 수 있는 사진이나 영상을 한 개 이상 선택해 주세요.'); return }

    setBusy(true)
    setError('')
    try {
      // 교사가 입력한 이름이 현재 팀과 같으면 그 팀의 기록으로 연결하고, 예전 팀이면 이름만 저장합니다.
      const keepsTeam = record !== null && teamName.trim() === record.teamName
      const teamId = team?.id ?? (keepsTeam ? record.teamId : teams.find((t) => t.name === teamName.trim())?.id ?? null)
      const id = await saveGalleryRecord(recordId, { teamId, teamName, year: yearNumber, title, description })
      if (mounted.current) setRecordId(id)

      const firstOrder = Math.max(-1, ...(record?.media ?? []).map((m) => m.sortOrder)) + 1
      const queue = items.map((item, index) => ({ item, order: firstOrder + index })).filter(({ item }) => item.status !== 'done')
      let failed = 0
      const worker = async () => {
        // 화면을 나가면 남은 파일은 올리지 않습니다.
        for (let next = queue.shift(); next && mounted.current; next = queue.shift()) {
          const { item, order } = next
          patch(item.key, { status: 'uploading', error: undefined })
          try {
            await uploadGalleryFile(id, item.file, order)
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
      if (failed > 0) setError(`${failed}개를 올리지 못했어요. 나머지는 저장됐어요. 실패한 파일만 다시 올리거나 목록에서 빼 주세요.`)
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
        <p>한 실험에서 찍은 사진과 영상을 한꺼번에 골라 올려 주세요. 로그인한 모든 팀과 선생님이 볼 수 있어요.</p>
      </header>

      {record && record.media.length > 0 && <SavedMedia media={record.media} disabled={busy} onChanged={onChanged} />}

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

        <label className={`gallery-drop ${dragging ? 'is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}>
          <strong>{record ? '사진·영상 추가하기' : '사진·영상 고르기'}</strong>
          <span>여러 개를 한 번에 고르거나 여기로 끌어다 놓으세요. 사진은 자동으로 용량을 줄여요. 영상은 개당 {VIDEO_MAX_MB}MB 이하예요.</span>
          <input type="file" multiple accept="image/*,video/mp4,video/quicktime,video/webm" disabled={busy} onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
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

        {error && <p className="team-inline-error" role="alert">{error}</p>}
        <div className="archive-actions">
          <button type="button" className="outline-button" onClick={() => window.history.back()} disabled={busy}>취소</button>
          <button type="submit" className="primary-button" disabled={busy}>
            {busy ? '올리는 중...' : hasFailed && recordId ? '실패한 파일 다시 올리기' : record ? '저장하기' : '갤러리에 올리기'} <span>→</span>
          </button>
        </div>
      </form>
    </section>
  )
}

/** 이미 올라간 사진·영상. 하나씩 삭제할 수 있습니다. */
function SavedMedia({ media, disabled, onChanged }: { media: GalleryMedia[]; disabled: boolean; onChanged: () => Promise<void> }) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    signPaths(media.flatMap((m) => m.thumbPath ? [m.thumbPath] : []))
      .then((next) => { if (!cancelled) setUrls(next) })
      .catch((cause) => { if (!cancelled) setError(galleryError(cause)) })
    return () => { cancelled = true }
  }, [media])

  async function remove(item: GalleryMedia) {
    if (!window.confirm(`이 ${item.kind === 'photo' ? '사진' : '영상'}을 삭제할까요? 삭제하면 복구할 수 없어요.`)) return
    setDeletingId(item.id)
    setError('')
    try {
      await deleteGalleryMedia(item)
      await onChanged()
    } catch (cause) {
      setError(galleryError(cause))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="gallery-saved">
      <h2>올라간 사진·영상 <span>{media.length}</span></h2>
      <ul>
        {media.map((item, index) => (
          <li key={item.id}>
            <span className="gallery-thumb">
              {item.thumbPath && urls[item.thumbPath] && <img src={urls[item.thumbPath]} alt={item.caption || `${index + 1}번 사진`} loading="lazy" />}
              {item.kind === 'video' && <b aria-hidden="true">▶</b>}
            </span>
            <button type="button" className="danger-button" aria-label={`${index + 1}번 삭제`} disabled={disabled || deletingId !== null} onClick={() => void remove(item)}>{deletingId === item.id ? '삭제 중...' : '삭제'}</button>
          </li>
        ))}
      </ul>
      {error && <p className="team-inline-error" role="alert">{error}</p>}
    </div>
  )
}
