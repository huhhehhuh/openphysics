// 갤러리(사진·영상 기록)가 DB·저장소와 주고받는 요청을 모은 파일입니다.
// 필요한 DB 설정: docs/sql/gallery_migration.sql
//
// 기록과 파일 목록은 gallery_records / gallery_media 표에, 파일은 비공개 저장소 'gallery' 에 저장합니다.
// 나중에 다른 저장 서비스로 옮길 때는 uploadGalleryFile / signPaths / removeFiles 만 바꾸면 됩니다.
import { supabase } from '../../lib/supabase'

const BUCKET = 'gallery'
/** 올리기 전에 사진의 긴 변을 이 크기로 줄입니다. 무료 저장 용량(1GB)을 아끼기 위한 값입니다. */
const PHOTO_MAX_PX = 1920
const THUMB_MAX_PX = 480
export const VIDEO_MAX_MB = 50
const SIGNED_SECONDS = 60 * 60
const VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }

export type GalleryMedia = {
  id: string
  kind: 'photo' | 'video'
  filePath: string
  thumbPath: string | null
  caption: string
  sortOrder: number
}

/** 기록 한 건 = 한 팀이 한 실험에서 남긴 사진·영상 묶음 */
export type GalleryRecord = {
  id: string
  teamId: string | null
  year: number
  teamName: string
  title: string
  description: string
  media: GalleryMedia[]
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
  if (/maximum allowed size|too large/i.test(message)) return `파일이 너무 커요. 영상은 ${VIDEO_MAX_MB}MB 이하만 올릴 수 있어요.`
  if (/quota|exceed/i.test(message)) return '저장 공간이 부족할 수 있어요. 저장소 담당자에게 알려 주세요.'
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return '인터넷 연결을 확인한 뒤 다시 시도해 주세요.'
  return `문제가 생겼어요: ${message}`
}

// ---------- 보기 ----------

type MediaRow = { id: string; kind: 'photo' | 'video'; file_path: string; thumb_path: string | null; caption: string; sort_order: number }
type RecordRow = { id: string; team_id: string | null; team_name: string; year: number; title: string; description: string; gallery_media: MediaRow[] }

export async function fetchGalleryRecords(): Promise<GalleryRecord[]> {
  const { data, error } = await db().from('gallery_records')
    .select('id, team_id, team_name, year, title, description, gallery_media(id, kind, file_path, thumb_path, caption, sort_order)')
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
    media: row.gallery_media.map((m) => ({ id: m.id, kind: m.kind, filePath: m.file_path, thumbPath: m.thumb_path, caption: m.caption, sortOrder: m.sort_order })),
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

const extensionOf = (file: File) => file.name.split('.').pop()?.toLowerCase() ?? ''

export function mediaKind(file: File): GalleryMedia['kind'] | null {
  if (file.type.startsWith('image/') || /^(jpe?g|png|webp|gif|heic|heif)$/.test(extensionOf(file))) return 'photo'
  if (extensionOf(file) in VIDEO_TYPES || Object.values(VIDEO_TYPES).includes(file.type)) return 'video'
  return null
}

/** 올릴 수 없는 파일이면 이유를, 괜찮으면 null 을 돌려줍니다. */
export function checkGalleryFile(file: File): string | null {
  const kind = mediaKind(file)
  if (!kind) return '사진이나 영상(MP4, MOV, WebM) 파일이 아니에요.'
  if (kind === 'video' && file.size > VIDEO_MAX_MB * 1024 * 1024) return `영상은 ${VIDEO_MAX_MB}MB 이하만 올릴 수 있어요.`
  return null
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

/** 파일 하나를 올리고 기록에 연결합니다. 중간에 실패하면 이미 올린 파일을 지웁니다. */
export async function uploadGalleryFile(recordId: string, file: File, sortOrder: number): Promise<void> {
  const problem = checkGalleryFile(file)
  if (problem) throw new FriendlyError(problem)
  const kind = mediaKind(file)!
  const name = `${recordId}/${crypto.randomUUID()}`
  const uploaded: string[] = []

  async function put(path: string, body: Blob, contentType: string) {
    const { error } = await db().storage.from(BUCKET).upload(path, body, { contentType, cacheControl: '31536000' })
    if (error) throw error
    uploaded.push(path)
    return path
  }

  try {
    let filePath: string
    let thumbPath: string | null = null
    if (kind === 'photo') {
      const { full, thumb } = await shrinkPhoto(file)
      filePath = await put(`${name}.jpg`, full, 'image/jpeg')
      thumbPath = await put(`${name}_thumb.jpg`, thumb, 'image/jpeg')
    } else {
      const type = VIDEO_TYPES[extensionOf(file)] ?? file.type
      const extension = Object.keys(VIDEO_TYPES).find((key) => VIDEO_TYPES[key] === type)
      filePath = await put(`${name}.${extension}`, file, type)
    }
    const { error } = await db().from('gallery_media').insert({ record_id: recordId, kind, file_path: filePath, thumb_path: thumbPath, sort_order: sortOrder })
    if (error) throw error
  } catch (cause) {
    if (uploaded.length > 0) await db().storage.from(BUCKET).remove(uploaded)
    throw cause
  }
}

// 파일을 먼저 지웁니다. 표를 먼저 지우면 파일 삭제가 실패했을 때 용량만 차지하는 파일이 남습니다.
async function removeFiles(media: GalleryMedia[]) {
  const paths = media.flatMap((m) => m.thumbPath ? [m.filePath, m.thumbPath] : [m.filePath])
  for (let i = 0; i < paths.length; i += 200) {
    const { error } = await db().storage.from(BUCKET).remove(paths.slice(i, i + 200))
    if (error) throw error
  }
}

export async function deleteGalleryMedia(media: GalleryMedia): Promise<void> {
  await removeFiles([media])
  const { error } = await db().from('gallery_media').delete().eq('id', media.id)
  if (error) throw error
}

export async function deleteGalleryRecord(record: GalleryRecord): Promise<void> {
  await removeFiles(record.media)
  const { error } = await db().from('gallery_records').delete().eq('id', record.id)
  if (error) throw error
}
