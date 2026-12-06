import clsx from 'clsx'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import type { BenchmarkReport } from '../../services/evolution/benchmarks.js'
import {
  ANALYZING_BENCHMARK_CASES,
  runAnalyzingBenchmarks,
} from '../../services/evolution/releaseMetrics.js'
import {
  compareBenchmarkRuns,
  deriveMemoryDecisions,
  deriveProposalEvidence,
  deriveSkillEvidence,
  deriveToolReliability,
  deriveWeakAreas,
  recordBenchmarkRun,
  useAgentEvolution,
  type BenchmarkSnapshot,
} from '../../services/evolution/agentEvolution.js'
import { MobileHeader } from '../session/MobileHeader.js'
import styles from './Analyzing.module.css'

/**
 * Analyzing（v1.23.0 · تطور ذكاء الوكيل — تحت My Gemo）:
 * الصفحة تجيب سؤالًا واحدًا: «كيف تحسّن الوكيل قدراته من خلال العمل الفعلي؟»
 * كل قسم متصل بمخزن حقيقي — لا إحصاءات تطبيق ولا أرقام مُختلقة:
 *  - بنش مارك حي (runBenchmarks الرسمية على الخدمات النقية) + تاريخ لقطات
 *    بظروف موثقة → مقارنة قبل/بعد عدالة؛
 *  - سجل الأدلة الخمسة (observed / strategy / verified / code-change / proposal)
 *    من memory / Skill Bank / improvements / سجل التنسيق الفعلي؛
 *  - موثوقية الأدوات + المناطق الضعيفة من toolMetrics الحقيقية؛
 *  - الحدود الصادقة معلنة: لا تدريب للنموذج، لا درجات مُختلقة،
 *    والاقتراحات غير المُختبرة لا تُعرض كقدرات مكتسبة.
 */

const EvidenceGlyph = ({ kind }: { kind: 'bench' | 'ledger' | 'reliability' | 'boundary' }) => (
  <svg viewBox="0 0 16 16" width={15} height={15} fill="none" aria-hidden>
    {kind === 'bench' ? (
      <>
        <path d="M8 13.4a5.4 5.4 0 1 1 0-10.8 5.4 5.4 0 0 1 0 10.8z" stroke="currentColor" strokeWidth="1.25" />
        <path d="M8 5.6V8l1.8 1.6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ) : kind === 'ledger' ? (
      <>
        <path d="M3.4 2.6v10.8" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        <circle cx="3.4" cy="4.6" r="1.5" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="3.4" cy="8.4" r="1.5" stroke="currentColor" strokeWidth="1.2" />
        <path d="M6.6 4.6h6.8M6.6 8.4h4.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </>
    ) : kind === 'reliability' ? (
      <>
        <path d="M2.2 9.4l3.2-3.8 2.6 2.4 3-4 2.8 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M2.2 13.2h11.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </>
    ) : (
      <>
        <path d="M8 2.6a5.4 5.4 0 1 1 0 10.8 5.4 5.4 0 0 1 0-10.8z" stroke="currentColor" strokeWidth="1.25" />
        <path d="M8 5v3.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="8" cy="10.8" r="0.9" fill="currentColor" />
      </>
    )}
  </svg>
)

const BackGlyph = () => (
  <svg viewBox="0 0 16 16" width={15} height={15} fill="none" aria-hidden>
    <path d="M9.8 3.2L5 8l4.8 4.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const SparkGlyph = () => (
  <svg viewBox="0 0 20 20" width={22} height={22} fill="none" aria-hidden>
    <rect x="2.4" y="11" width="3" height="6.4" rx="1.2" stroke="#3964fe" strokeWidth="1.3" />
    <rect x="8.5" y="7.4" width="3" height="10" rx="1.2" stroke="#14b8a6" strokeWidth="1.3" />
    <rect x="14.6" y="3.4" width="3" height="14" rx="1.2" stroke="#8b5cf6" strokeWidth="1.3" />
    <path d="M3.6 8.8l5-4.6 3.4 2.6 4.6-4" stroke="#f59e0b" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/* ---------- رسم مقارنة القياس قبل/بعد (SVG يدوي) ---------- */

const COMPARE_W = 720
const COMPARE_H = 190
const C_PAD = { top: 18, right: 16, bottom: 30, left: 46 }

const CompareChart = ({ data }: { data: { label: string; before: number; after: number }[] }) => {
  const n = Math.max(1, data.length)
  const innerW = COMPARE_W - C_PAD.left - C_PAD.right
  const innerH = COMPARE_H - C_PAD.top - C_PAD.bottom
  const maxValue = Math.max(0.001, ...data.flatMap((d) => [d.before, d.after]))
  const step = innerW / n
  const y = (v: number) => C_PAD.top + innerH - (v / maxValue) * innerH
  const yBase = C_PAD.top + innerH
  const numFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
  return (
    <svg className={styles.compareSvg} viewBox={`0 0 ${COMPARE_W} ${COMPARE_H}`} role="img" aria-label="Benchmark before/after comparison">
      {[0.5, 1].map((t) => (
        <g key={t}>
          <line x1={C_PAD.left} x2={COMPARE_W - C_PAD.right} y1={yBase - t * innerH} y2={yBase - t * innerH} className={styles.gridLine} />
          <text x={C_PAD.left - 7} y={yBase - t * innerH + 3} textAnchor="end" className={styles.axisText}>
            {numFmt.format(Math.round(maxValue * t * 10) / 10)}
          </text>
        </g>
      ))}
      <line x1={C_PAD.left} x2={COMPARE_W - C_PAD.right} y1={yBase} y2={yBase} className={styles.axisLine} />
      {data.map((d, i) => {
        const cx = C_PAD.left + (i + 0.5) * step
        const barW = Math.min(step * 0.26, 22)
        const beforeY = y(d.before)
        const afterY = y(d.after)
        return (
          <g key={d.label}>
            <rect x={cx - barW - 1.5} y={beforeY} width={barW} height={Math.max(1.5, yBase - beforeY)} rx={3} className={styles.compareBarBefore}>
              <title>{`${d.label} — before: ${numFmt.format(d.before)}`}</title>
            </rect>
            <rect x={cx + 1.5} y={afterY} width={barW} height={Math.max(1.5, yBase - afterY)} rx={3} className={styles.compareBarAfter}>
              <title>{`${d.label} — after: ${numFmt.format(d.after)}`}</title>
            </rect>
          </g>
        )
      })}
    </svg>
  )
}

/* ---------- الصفحة ---------- */

export const Analyzing = ({ onBack }: { onBack: () => void }) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const orchestration = useAgentEvolution((state) => state.orchestration)
  const benchmarkHistory = useAgentEvolution((state) => state.benchmarks)

  const [report, setReport] = useState<BenchmarkReport | null>(null)
  const [benchRunning, setBenchRunning] = useState(true)
  const runSeq = useRef(0)

  const runSuite = useCallback(() => {
    const seq = ++runSeq.current
    setBenchRunning(true)
    void runAnalyzingBenchmarks().then((result) => {
      if (seq === runSeq.current) {
        setReport(result)
        // كل تشغيل = لقطة موثقة بظروفها — أساس المقارنة العادلة قبل/بعد
        recordBenchmarkRun(result)
        setBenchRunning(false)
      }
    })
  }, [])
  useEffect(runSuite, [runSuite])

  const skills = useMemo(() => deriveSkillEvidence(), [])
  const proposals = useMemo(() => deriveProposalEvidence(), [])
  const decisions = useMemo(() => deriveMemoryDecisions(), [])
  const toolStats = useMemo(() => deriveToolReliability(), [])
  const weakAreas = useMemo(() => deriveWeakAreas(), [])

  const numFmt = new Intl.NumberFormat('en-US')
  const approved = proposals.filter((p) => p.status === 'approved')
  const pending = proposals.filter((p) => p.status === 'pending')

  // مقارنة عدالة: أحدث لقطتين بظروف متطابقة (عدد الحالات نفسه)
  const comparable = useMemo(() => {
    const usable = benchmarkHistory.filter(
      (snapshot) => snapshot.conditions.caseCount === ANALYZING_BENCHMARK_CASES.length
    )
    return usable.length >= 2 ? { older: usable[1] as BenchmarkSnapshot, newer: usable[0] as BenchmarkSnapshot } : null
  }, [benchmarkHistory])
  const comparison = useMemo(() => (comparable ? compareBenchmarkRuns(comparable.older, comparable.newer) : []), [comparable])

  return (
    <div className={styles.container}>
      {isMobile ? <MobileHeader /> : null}
      <div className={clsx(styles.page, 'motion-page')}>
        {/* ---------- Header ---------- */}
        <header className={styles.header}>
          <button type="button" className={styles.backButton} onClick={onBack} aria-label={t('gemoProfileTitle')}>
            <BackGlyph />
            <span>{t('gemoProfileTitle')}</span>
          </button>
          <div className={styles.headingRow}>
            <div className={styles.headingText}>
              <h1 className={styles.title}>{t('analyzingTitle')}</h1>
              <p className={styles.subtitle}>{t('analyzingEvolutionSubtitle')}</p>
            </div>
            <span className={styles.versionPill}>{t('analyzingEvolutionBadge')}</span>
          </div>
        </header>

        {/* ---------- KPI ---------- */}
        <div className={styles.kpiRow}>
          <div className={styles.kpiCard} style={{ '--stagger-i': 0 } as CSSProperties}>
            <span className={styles.kpiValue}>{numFmt.format(skills.length)}</span>
            <span className={styles.kpiLabel}>{t('analyzingKpiSkills')}</span>
          </div>
          <div className={styles.kpiCard} style={{ '--stagger-i': 1 } as CSSProperties}>
            <span className={clsx(styles.kpiValue, approved.length > 0 && styles.kpiGood)}>{numFmt.format(approved.length)}</span>
            <span className={styles.kpiLabel}>{t('analyzingKpiVerified')}</span>
          </div>
          <div className={styles.kpiCard} style={{ '--stagger-i': 2 } as CSSProperties}>
            <span className={clsx(styles.kpiValue, pending.length > 0 && styles.kpiPending)}>{numFmt.format(pending.length)}</span>
            <span className={styles.kpiLabel}>{t('analyzingKpiProposals')}</span>
          </div>
          <div className={styles.kpiCard} style={{ '--stagger-i': 3 } as CSSProperties}>
            <span className={clsx(styles.kpiValue, report && report.pass && styles.kpiGood)}>
              {report ? `${numFmt.format(report.results.filter((r) => r.pass).length)}/${numFmt.format(report.results.length)}` : '…'}
            </span>
            <span className={styles.kpiLabel}>{benchRunning ? t('analyzingBenchRunning') : t('analyzingKpiBench')}</span>
          </div>
        </div>

        {/* ---------- Live benchmarks + before/after ---------- */}
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>
              <EvidenceGlyph kind="bench" />
              {t('analyzingBenchTitle')}
            </h2>
            <p className={styles.sectionDesc}>{t('analyzingBenchDesc')}</p>
          </div>
          <div className={styles.card}>
            <div className={styles.benchToolbar}>
              <span
                className={clsx(
                  styles.benchVerdict,
                  benchRunning && styles.benchVerdictRunning,
                  report?.pass === true && styles.benchVerdictPass,
                  report?.pass === false && styles.benchVerdictFail
                )}
              >
                {benchRunning
                  ? t('analyzingBenchRunning')
                  : report?.pass
                    ? t('analyzingBenchAllPass')
                    : t('analyzingBenchRegress', { count: String(report?.regressions.length ?? 0) })}
              </span>
              <span className={styles.benchMeta}>
                {report && !benchRunning ? t('analyzingBenchDuration', { ms: numFmt.format(report.durationMs) }) : ''}
              </span>
              <button type="button" className={styles.benchRun} onClick={runSuite} disabled={benchRunning}>
                {benchRunning ? t('analyzingBenchRunning') : t('analyzingBenchRun')}
              </button>
            </div>
            <div className={styles.benchTableWrap}>
              <table className={styles.benchTable}>
                <thead>
                  <tr>
                    <th>{t('analyzingBenchColCheck')}</th>
                    <th className={styles.numCol}>{t('analyzingBenchColValue')}</th>
                    <th className={styles.numCol}>{t('analyzingBenchColBaseline')}</th>
                    <th className={styles.numCol}>{t('analyzingBenchColDelta')}</th>
                    <th className={styles.statusCol}>{t('analyzingBenchColStatus')}</th>
                  </tr>
                </thead>
                <tbody>
                  {benchRunning && !report
                    ? Array.from({ length: ANALYZING_BENCHMARK_CASES.length }, (_, i) => (
                        <tr key={`sk-${i}`}>
                          <td><span className={styles.benchSkeleton} style={{ width: `${58 + ((i * 13) % 30)}%` }} /></td>
                          <td colSpan={4}><span className={styles.benchSkeleton} style={{ width: '34%' }} /></td>
                        </tr>
                      ))
                    : (report?.results ?? []).map((result) => (
                        <tr key={result.label} title={result.note}>
                          <td className={styles.benchLabel}>{result.label}</td>
                          <td className={styles.numCol}>
                            {result.kind === 'latency_ms' ? t('analyzingBenchMs', { value: result.value.toFixed(1) }) : result.value.toFixed(2)}
                          </td>
                          <td className={styles.numCol}>
                            {result.kind === 'latency_ms' ? t('analyzingBenchMs', { value: result.baseline.toFixed(1) }) : result.baseline.toFixed(2)}
                          </td>
                          <td className={clsx(styles.numCol, result.deltaPct >= 0 ? styles.deltaGood : styles.deltaBad)}>
                            {result.deltaPct >= 0 ? '+' : ''}
                            {result.deltaPct.toFixed(0)}%
                          </td>
                          <td className={styles.statusCol}>
                            <span className={clsx(result.pass ? styles.chipPass : styles.chipFail)}>
                              {result.pass ? 'PASS' : 'FAIL'}
                            </span>
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
            {comparable && comparison.length > 0 ? (
              <div className={styles.compareBlock}>
                <h3 className={styles.modelsTitle}>
                  {t('analyzingCompareTitle', {
                    before: numFmt.format(comparable.older.passCount),
                    after: numFmt.format(comparable.newer.passCount),
                  })}
                </h3>
                <CompareChart data={comparison.map((c) => ({ label: c.label, before: c.before, after: c.after }))} />
                <table className={styles.benchTable}>
                  <thead>
                    <tr>
                      <th>{t('analyzingBenchColCheck')}</th>
                      <th className={styles.numCol}>{t('analyzingCompareBefore')}</th>
                      <th className={styles.numCol}>{t('analyzingCompareAfter')}</th>
                      <th className={styles.numCol}>{t('analyzingCompareDelta')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.map((row) => (
                      <tr key={row.label}>
                        <td className={styles.benchLabel}>{row.label}</td>
                        <td className={styles.numCol}>{row.before.toFixed(row.kind === 'score' ? 2 : 1)}</td>
                        <td className={styles.numCol}>{row.after.toFixed(row.kind === 'score' ? 2 : 1)}</td>
                        <td className={clsx(styles.numCol, row.deltaPct >= 0 ? styles.deltaGood : styles.deltaBad)}>
                          {row.deltaPct >= 0 ? '+' : ''}
                          {row.deltaPct.toFixed(0)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.compareHint}>{t('analyzingCompareHint')}</p>
            )}
          </div>
        </section>

        {/* ---------- Evidence ledger ---------- */}
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>
              <EvidenceGlyph kind="ledger" />
              {t('analyzingLedgerTitle')}
            </h2>
            <p className={styles.sectionDesc}>{t('analyzingLedgerDesc')}</p>
          </div>
          <div className={styles.card}>
            <div className={styles.evidenceList}>
              {pending.map((proposal) => (
                <div key={proposal.id} className={styles.evidenceRow}>
                  <span className={clsx(styles.evidenceBadge, styles.evidenceProposal)}>PROPOSAL</span>
                  <div className={styles.evidenceBody}>
                    <strong>{proposal.taskSummary}</strong>
                    <span className={styles.evidenceDetail}>{proposal.evidence}</span>
                    <span className={styles.evidenceDetail}>{proposal.proposedRule}</span>
                  </div>
                </div>
              ))}
              {approved.map((proposal) => (
                <div key={proposal.id} className={styles.evidenceRow}>
                  <span className={clsx(styles.evidenceBadge, styles.evidenceVerified)}>VERIFIED</span>
                  <div className={styles.evidenceBody}>
                    <strong>{proposal.taskSummary}</strong>
                    <span className={styles.evidenceDetail}>{proposal.evidence}</span>
                    <span className={styles.evidenceDetail}>{t('analyzingVerifiedRule')}: {proposal.proposedRule}</span>
                  </div>
                </div>
              ))}
              {skills.map((skill) => (
                <div key={skill.id} className={styles.evidenceRow}>
                  <span className={clsx(styles.evidenceBadge, styles.evidenceStrategy)}>STRATEGY</span>
                  <div className={styles.evidenceBody}>
                    <strong>
                      {skill.name} · v{skill.version} · {t('analyzingSkillUses', { count: numFmt.format(skill.uses) })}
                    </strong>
                    <span className={styles.evidenceDetail}>{skill.description}</span>
                  </div>
                </div>
              ))}
              {decisions.count > 0 ? (
                <div className={styles.evidenceRow}>
                  <span className={clsx(styles.evidenceBadge, styles.evidenceObserved)}>OBSERVED</span>
                  <div className={styles.evidenceBody}>
                    <strong>{t('analyzingMemoryDecisions', { count: numFmt.format(decisions.count) })}</strong>
                    <span className={styles.evidenceDetail}>{t('analyzingMemoryDecisionsDesc')}</span>
                  </div>
                </div>
              ) : null}
              {orchestration.slice(0, 12).map((record) => (
                <div key={record.id} className={styles.evidenceRow}>
                  <span className={clsx(styles.evidenceBadge, record.ok ? styles.evidenceVerified : styles.evidenceProposal)}>
                    ORCHESTRATION
                  </span>
                  <div className={styles.evidenceBody}>
                    <strong>
                      {record.role} · depth {record.depth} · {record.steps} steps ·{' '}
                      {record.filesWritten.length > 0 ? record.filesWritten.join(', ') : 'no files'}
                    </strong>
                    {record.conflicts && record.conflicts.length > 0 ? (
                      <span className={styles.evidenceConflict}>
                        {t('analyzingConflictsDetected', { count: String(record.conflicts.length) })}: {record.conflicts.join(', ')}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
              {pending.length === 0 && approved.length === 0 && skills.length === 0 && orchestration.length === 0 ? (
                <p className={styles.usageEmptyText}>{t('analyzingLedgerEmpty')}</p>
              ) : null}
            </div>
          </div>
        </section>

        {/* ---------- Tool reliability + weak areas ---------- */}
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>
              <EvidenceGlyph kind="reliability" />
              {t('analyzingReliabilityTitle')}
            </h2>
            <p className={styles.sectionDesc}>{t('analyzingReliabilityDesc')}</p>
          </div>
          <div className={clsx(styles.card, toolStats.length === 0 && styles.cardMuted)}>
            {toolStats.length === 0 ? (
              <p className={styles.usageEmptyText}>{t('analyzingReliabilityEmpty')}</p>
            ) : (
              <>
                <div className={styles.contextList}>
                  {toolStats.slice(0, 12).map((stats) => (
                    <div key={stats.tool} className={styles.contextRow}>
                      <span className={styles.contextLabel}>{stats.tool}</span>
                      <div className={styles.contextTrack}>
                        <span
                          className={clsx(styles.contextFill, stats.successRate < 0.7 && styles.contextFillWeak)}
                          style={
                            stats.successRate >= 0.7
                              ? undefined
                              : ({ '--bar-accent': '#ef5b5b' } as CSSProperties)
                          }
                        />
                      </div>
                      <span className={styles.contextCount}>
                        {Math.round(stats.successRate * 100)}%
                        <em className={styles.contextShare}>
                          {t('analyzingReliabilityMeta', {
                            runs: numFmt.format(stats.runs),
                            p95: numFmt.format(stats.p95Ms),
                          })}
                        </em>
                      </span>
                    </div>
                  ))}
                </div>
                {weakAreas.length > 0 ? (
                  <p className={styles.weakAreasNote}>
                    {t('analyzingWeakAreas', { count: String(weakAreas.length) })}:{' '}
                    {weakAreas.map((stats) => `${stats.tool} (${Math.round(stats.successRate * 100)}%)`).join(', ')}
                  </p>
                ) : null}
              </>
            )}
          </div>
        </section>

        {/* ---------- Honest boundaries + sources ---------- */}
        <p className={styles.sourcesNote}>
          <EvidenceGlyph kind="boundary" />
          {t('analyzingBoundariesNote')}
        </p>
        <p className={styles.sourcesNote}>
          <SparkGlyph />
          {t('analyzingSourcesNote')}
        </p>
      </div>
    </div>
  )
}
