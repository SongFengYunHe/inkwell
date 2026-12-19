/** M17 工作区骨架共享类型 */

export interface FooterSlots {
  left: HTMLElement | null
  right: HTMLElement | null
}

export type ChapterTab = 'brief' | 'draft'

export type DocKey = 'outline' | 'volumes' | 'characters' | 'truth'

export const DOC_KEYS: DocKey[] = ['outline', 'volumes', 'characters', 'truth']
