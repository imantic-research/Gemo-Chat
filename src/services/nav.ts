import { create } from 'zustand'

/**
 * 页面导航（v9.0 unified shell）：侧边栏在页面之间导航：
 * chat（统一会话空间）/ skills（Skills Center）。
 * v1.40.0：my-gemo 页面整体移除（用户命令）—— 导航只剩会话与 Skills Center。
 * 选择会话或新建会话时自动回到 chat 页。
 *
 * v1.59.0（用户命令 «لما اضغط علي اسم سكيلز اقدر ادخل صفحه وتظهر لي شنو
 * مكتوب في السكيلز»）：新增 skill-detail 页 —— 带 skillId 参数，展示该技能
 * 的真实 SKILL.md 全文 + Mistral 同款底部操作条（Try skill / Enable-Disable）。
 */

export type AppPage = 'chat' | 'plugins' | 'skill-detail'

type PageNavState = {
  page: AppPage
  /** skill-detail 页的目标技能 id（openPage('skill-detail', id) 时携带） */
  detailSkillId: string | null
}

export const usePageNav = create<PageNavState>(() => ({ page: 'chat', detailSkillId: null }))

export const openPage = (page: AppPage, detailSkillId?: string) => {
  usePageNav.setState({
    page,
    detailSkillId: page === 'skill-detail' ? (detailSkillId ?? null) : null,
  })
}

export const backToChat = () => {
  usePageNav.setState({ page: 'chat', detailSkillId: null })
}

export const currentPage = (): AppPage => usePageNav.getState().page
