// 갤러리(이전 학생들의 사진·영상 기록) 데이터를 가져오는 파일입니다.
//
// ⚠️ 아직 틀만 있는 상태입니다.
// 저장 방식(DB 표, 사진·영상 저장 위치)이 정해지지 않아서 지금은 항상 빈 목록을 돌려줍니다.
// 방식이 정해지면 fetchGalleryRecords 안만 채우면 되고, 화면(GalleryScreen)은 바꾸지 않아도 됩니다.

export type GalleryMedia = {
  id: string
  kind: 'photo' | 'video'
  url: string
  /** 목록에 쓰는 작은 그림. 사진은 없으면 url 을 그대로 씁니다. */
  thumbUrl?: string
  caption: string
}

/** 기록 한 건 = 한 팀이 한 실험에서 남긴 사진·영상 묶음 */
export type GalleryRecord = {
  id: string
  year: number
  teamName: string
  title: string
  description: string
  media: GalleryMedia[]
}

export async function fetchGalleryRecords(): Promise<GalleryRecord[]> {
  return []
}
