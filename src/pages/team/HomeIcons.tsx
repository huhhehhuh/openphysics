// 팀 홈에서 쓰는 아이콘. 모두 장식이라 화면 읽기 프로그램에는 읽히지 않습니다.
import type { ReactNode } from 'react'

const LINES = {
  atom: <><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" /><ellipse cx="12" cy="12" rx="10" ry="4" /><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" /><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" /></>,
  key: <><circle cx="15.5" cy="8.5" r="5" /><path d="M12 12l-8.5 8.5M6 18l2.5 2.5" /></>,
  logout: <path d="M9 4H5v16h4M10 12h10M16.5 8l4 4-4 4" />,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 2.5V7M16 2.5V7" /></>,
  journal: <><path d="M6 2.5h8.5L19.5 7.5v14H4.5v-19z" /><path d="M14.5 2.5v5h5M8 12.5h8M8 16.5h8" /></>,
  download: <path d="M12 3v11M7.5 10l4.5 4.5 4.5-4.5M3.5 15.5v4.5h17v-4.5" />,
  arrow: <path d="M4 12h15.5M14 6.5l5.5 5.5-5.5 5.5" />,
  check: <path d="M5.5 12.5l4.3 4.3 8.7-9.3" />,
} satisfies Record<string, ReactNode>

export function LineIcon({ name }: { name: keyof typeof LINES }) {
  return <svg className="line-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{LINES[name]}</svg>
}

const PICTURES = {
  stopwatch: (
    <g stroke="#e6dcae" strokeWidth="2.6">
      <path d="M20 4.5h8M24 5v5M37.5 12.5l3-3" />
      <circle cx="24" cy="27" r="16.5" fill="#e6dcae" fillOpacity=".2" />
      <path d="M24 17.5V27l6 4" />
    </g>
  ),
  report: (
    <g stroke="#a9694a" strokeWidth="2">
      <path d="M8 5h20l8 8v30H8z" fill="#fbeee4" />
      <path d="M28 5v8h8M14 17h14M14 23h12M14 29h7" />
      <path d="M13 37c2.5-5 4-4 4-1.5s2.5 1 4-.5" />
      <path d="M24.5 33.5L40 18l4 4-15.5 15.5-5.5 1.5z" fill="#f0b795" />
    </g>
  ),
  trophy: (
    <g stroke="#a07723" strokeWidth="2">
      <path d="M14 9H6c0 8 3 12 9.5 13M34 9h8c0 8-3 12-9.5 13" />
      <path d="M13.5 5h21v12c0 7-4.5 11.5-10.5 11.5S13.5 24 13.5 17z" fill="#f3cf72" />
      <path d="M18.5 10v7c0 2.5.8 4.5 2 6" stroke="#fdf0c8" />
      <path d="M21.5 28.5h5V36h-5z" fill="#e2b550" />
      <path d="M14.5 36h19v7h-19z" fill="#8a6a45" stroke="#6d5233" />
    </g>
  ),
  gallery: (
    <g stroke="#55796c" strokeWidth="2">
      <rect x="4" y="6" width="31" height="25" rx="3" fill="#eef5f0" />
      <circle cx="25.5" cy="13.5" r="3" fill="#f3d9a4" />
      <path d="M4.5 27l9-11 7.5 8.5 4-4 9.5 9.5" fill="#b9d3c4" />
      <rect x="22" y="24" width="22" height="18" rx="3" fill="#fbeee4" stroke="#a9694a" />
      <path d="M30.5 29v8l6.5-4z" fill="#e59f77" stroke="#a9694a" />
    </g>
  ),
  emptyCalendar: (
    <g stroke="#9db3a7" strokeWidth="2">
      <rect x="6" y="8" width="36" height="34" rx="4" fill="#ffffff" />
      <path d="M6 18v-6a4 4 0 0 1 4-4h28a4 4 0 0 1 4 4v6z" fill="#d5e3da" />
      <path d="M15 4v8M33 4v8" />
      <path d="M14 25h.01M21 25h.01M28 25h.01M35 25h.01M14 31h.01M21 31h.01M28 31h.01M35 31h.01M14 37h.01M21 37h.01M28 37h.01" strokeWidth="3.5" />
    </g>
  ),
} satisfies Record<string, ReactNode>

export type PictureName = keyof typeof PICTURES

export function Picture({ name }: { name: PictureName }) {
  return <svg className="home-picture" viewBox="0 0 48 48" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PICTURES[name]}</svg>
}
