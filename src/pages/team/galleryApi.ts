// 갤러리(사진·영상 기록)가 DB·저장소와 주고받는 요청을 모은 파일입니다.
// 필요한 DB 설정: docs/sql/gallery_migration.sql
//
// 사진은 비공개 저장소 'gallery' 에 올리고, 영상은 유튜브(일부 공개)에 올린 영상의 ID만 저장합니다.
// 나중에 사진을 다른 저장 서비스로 옮길 때는 uploadGalleryPhoto / signPaths / removeFiles 만 바꾸면 됩니다.
import { supabase } from '../../lib/supabase'

const BUCKET = 'gallery'
/** 올리기 전에 사진의 긴 변을 이 크기로 줄입니다. 무료 저장 용량(1GB)을 아끼기 위한 값입니다. */
const PHOTO_MAX_PX = 1920
const THUMB_MAX_PX = 480
const SIGNED_SECONDS = 60 * 60

export type GalleryPhoto = { id: string; filePath: string; thumbPath: string | null; caption: string; sortOrder: number }
/** 아직 저장하지 않은 영상은 id 가 없습니다. */
export type GalleryVideo = { id?: string; youtubeId: string }

/** 기록 한 건 = 한 팀이 한 실험에서 남긴 사진·영상 묶음 */
export type GalleryRecord = {
  id: string
  teamId: string | null
  year: number
  teamName: string
  title: string
  description: string
  photos: GalleryPhoto[]
  /** 보여 줄 순서대로 */
  videos: GalleryVideo[]
}

export type GalleryRecordInput = { teamId: string | null; teamName: string; year: number; title: string; description: string }

function db() {
  if (!supabase) throw new Error('Supabase 연결 정보(.env)가 설정되지 않았어요.')
  return supabase
}

/** 이미 학생이 이해할 수 있는 문장으로 쓴 오류 */
class FriendlyError extends Error {}

/** DB 오류를 학생이 이해할 수 있는 문장으로 바꿉니다. */
export function galleryError(error: unknown): string {
  if (error instanceof FriendlyError) return error.message
  const message = typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error)
  if (message.includes('row-level security') || message.includes('permission denied')) return '이 작업을 할 권한이 없어요. 다시 로그인해 주세요.'
  if (/does not exist|Bucket not found|schema cache/i.test(message)) return '갤러리용 DB 설정(docs/sql/gallery_migration.sql)이 아직 적용되지 않았어요. 저장소 담당자에게 알려 주세요.'
  if (/maximum allowed size|too large/i.test(message)) return '사진 파일이 너무 커요.'
  if (/quota|exceed/i.test(message)) return '저장 공간이 부족할 수 있어요. 저장소 담당자에게 알려 주세요.'
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return '인터넷 연결을 확인한 뒤 다시 시도해 주세요.'
  return `문제가 생겼어요: ${message}`
}

// ---------- 보기 ----------

type MediaRow = { id: string; kind: 'photo' | 'video'; file_path: string | null; thumb_path: string | null; youtube_id: string | null; caption: string; sort_order: number }
type RecordRow = { id: string; team_id: string | null; team_name: string; year: number; title: string; description: string; gallery_media: MediaRow[] }

export async function fetchGalleryRecords(): Promise<GalleryRecord[]> {
  const { data, error } = await db().from('gallery_records')
    .select('id, team_id, team_name, year, title, description, gallery_media(id, kind, file_path, thumb_path, youtube_id, caption, sort_order)')
    .order('year', { ascending: false }).order('created_at', { ascending: false })
    .order('sort_order', { referencedTable: 'gallery_media' }).order('created_at', { referencedTable: 'gallery_media' })
  if (error) throw error
  return (data as RecordRow[]).map((row) => ({
    id: row.id,
    teamId: row.team_id,
    teamName: row.team_name,
    year: row.year,
    title: row.title,
    description: row.description,
    photos: row.gallery_media.flatMap((m) => m.file_path ? [{ id: m.id, filePath: m.file_path, thumbPath: m.thumb_path, caption: m.caption, sortOrder: m.sort_order }] : []),
    videos: row.gallery_media.flatMap((m) => m.youtube_id ? [{ id: m.id, youtubeId: m.youtube_id }] : []),
  }))
}

/** 교사가 기록의 팀을 고를 때 쓰는 현재 팀 목록 */
export async function fetchGalleryTeams(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await db().from('teams').select('id, name').order('name')
  if (error) throw error
  return data
}

// 같은 파일의 주소를 다시 만들면 브라우저가 파일을 또 내려받습니다. 전송량을 아끼려고 만든 주소를 재사용합니다.
const signedCache = new Map<string, { url: string; expiresAt: number }>()

/** 비공개 파일을 잠깐(1시간) 볼 수 있는 주소를 만듭니다. 경로 → 주소 */
export async function signPaths(paths: string[]): Promise<Record<string, string>> {
  const now = Date.now()
  const fresh = (path: string) => (signedCache.get(path)?.expiresAt ?? 0) > now
  const missing = [...new Set(paths)].filter((path) => !fresh(path))
  for (let i = 0; i < missing.length; i += 200) {
    const { data, error } = await db().storage.from(BUCKET).createSignedUrls(missing.slice(i, i + 200), SIGNED_SECONDS)
    if (error) throw error
    for (const item of data) {
      if (item.path && item.signedUrl) signedCache.set(item.path, { url: item.signedUrl, expiresAt: now + (SIGNED_SECONDS - 600) * 1000 })
    }
  }
  return Object.fromEntries(paths.flatMap((path) => fresh(path) ? [[path, signedCache.get(path)!.url]] : []))
}

// ---------- 올리기·수정·삭제 ----------

export async function saveGalleryRecord(id: string | null, input: GalleryRecordInput): Promise<string> {
  const fields = { team_id: input.teamId, team_name: input.teamName.trim(), year: input.year, title: input.title.trim(), description: input.description.trim() }
  const query = id ? db().from('gallery_records').update(fields).eq('id', id) : db().from('gallery_records').insert(fields)
  const { data, error } = await query.select('id').single()
  if (error) throw error
  return (data as { id: string }).id
}

/** 올릴 수 없는 파일이면 이유를, 괜찮으면 null 을 돌려줍니다. */
export function checkPhotoFile(file: File): string | null {
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) return null
  return file.type.startsWith('video/') ? '영상은 아래 영상 칸에 유튜브 링크로 올려 주세요.' : '사진 파일이 아니에요.'
}

function drawJpeg(image: ImageBitmap, maxPx: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxPx / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('사진을 처리하지 못했어요.'))
  context.fillStyle = '#ffffff' // 투명한 PNG 의 배경
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('사진을 처리하지 못했어요.')), 'image/jpeg', quality))
}

/** 화면용 사진과 목록용 작은 사진을 만듭니다. 다시 그리는 과정에서 촬영 위치(GPS) 정보도 지워집니다. */
async function shrinkPhoto(file: File) {
  let image: ImageBitmap
  try {
    image = await createImageBitmap(file)
  } catch {
    throw new FriendlyError('이 브라우저에서 열 수 없는 사진이에요. HEIC 사진이라면 JPG로 바꿔서 올려 주세요.')
  }
  try {
    return { full: await drawJpeg(image, PHOTO_MAX_PX, 0.82), thumb: await drawJpeg(image, THUMB_MAX_PX, 0.75) }
  } finally {
    image.close()
  }
}

/** 사진 한 장을 올리고 기록에 연결합니다. 중간에 실패하면 이미 올린 파일을 지웁니다. */
export async function uploadGalleryPhoto(recordId: string, file: File, sortOrder: number): Promise<void> {
  const problem = checkPhotoFile(file)
  if (problem) throw new FriendlyError(problem)
  const { full, thumb } = await shrinkPhoto(file)
  const name = `${recordId}/${crypto.randomUUID()}`
  const uploaded: string[] = []

  async function put(path: string, body: Blob) {
    const { error } = await db().storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg', cacheControl: '31536000' })
    if (error) throw error
    uploaded.push(path)
    return path
  }

  try {
    const filePath = await put(`${name}.jpg`, full)
    const thumbPath = await put(`${name}_thumb.jpg`, thumb)
    const { error } = await db().from('gallery_media').insert({ record_id: recordId, kind: 'photo', file_path: filePath, thumb_path: thumbPath, sort_order: sortOrder })
    if (error) throw error
  } catch (cause) {
    if (uploaded.length > 0) await db().storage.from(BUCKET).remove(uploaded)
    throw cause
  }
}

// 파일을 먼저 지웁니다. 표를 먼저 지우면 파일 삭제가 실패했을 때 용량만 차지하는 파일이 남습니다.
async function removeFiles(photos: GalleryPhoto[]) {
  const paths = photos.flatMap((photo) => photo.thumbPath ? [photo.filePath, photo.thumbPath] : [photo.filePath])
  for (let i = 0; i < paths.length; i += 200) {
    const { error } = await db().storage.from(BUCKET).remove(paths.slice(i, i + 200))
    if (error) throw error
  }
}

export async function deleteGalleryPhoto(photo: GalleryPhoto): Promise<void> {
  await removeFiles([photo])
  const { error } = await db().from('gallery_media').delete().eq('id', photo.id)
  if (error) throw error
}

export async function deleteGalleryRecord(record: GalleryRecord): Promise<void> {
  await removeFiles(record.photos)
  const { error } = await db().from('gallery_records').delete().eq('id', record.id)
  if (error) throw error
}

// ---------- 유튜브 영상 ----------

/** 유튜브 링크에서 영상 ID를 꺼냅니다. 영상 링크가 아니면 null */
export function youtubeIdFrom(link: string): string | null {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`)
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '')
  const [first, second] = url.pathname.split('/').filter(Boolean)
  const id = host === 'youtu.be' ? first
    : host !== 'youtube.com' && host !== 'youtube-nocookie.com' ? null
      : first === 'watch' ? url.searchParams.get('v')
        : ['shorts', 'embed', 'live'].includes(first) ? second : null
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
}

export const youtubeThumb = (youtubeId: string) => `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`

/** 고른 영상부터 마지막 영상까지 차례대로 이어서 재생하는 주소 */
export function youtubeEmbed(videos: GalleryVideo[], start: number): string {
  const [first, ...rest] = videos.slice(start).map((video) => video.youtubeId)
  const query = new URLSearchParams({ rel: '0', playsinline: '1', ...(rest.length > 0 && { playlist: rest.join(',') }) })
  return `https://www.youtube-nocookie.com/embed/${first}?${query}`
}

/** 화면의 영상 목록(순서 포함)과 DB를 맞춥니다. 저장된 id 가 채워진 목록을 돌려줍니다. */
export async function saveGalleryVideos(recordId: string, saved: GalleryVideo[], videos: GalleryVideo[]): Promise<GalleryVideo[]> {
  const table = () => db().from('gallery_media')
  const keptIds = new Set(videos.map((video) => video.id))
  const removedIds = saved.flatMap((video) => video.id && !keptIds.has(video.id) ? [video.id] : [])
  if (removedIds.length > 0) {
    const { error } = await table().delete().in('id', removedIds)
    if (error) throw error
  }
  for (const [index, video] of videos.entries()) {
    if (!video.id) continue
    const { error } = await table().update({ sort_order: index }).eq('id', video.id)
    if (error) throw error
  }
  // 추가는 한 번에 처리되므로, 실패한 뒤 다시 저장해도 영상이 중복되지 않습니다.
  const added = videos.flatMap((video, index) => video.id ? [] : [{ record_id: recordId, kind: 'video', youtube_id: video.youtubeId, sort_order: index }])
  if (added.length === 0) return videos
  const { data, error } = await table().insert(added).select('id, youtube_id')
  if (error) throw error
  const newIds = new Map((data as { id: string; youtube_id: string }[]).map((row) => [row.youtube_id, row.id]))
  return videos.map((video) => video.id ? video : { ...video, id: newIds.get(video.youtubeId) })
}
