import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildActivitySummary,
  type ActivityEvent,
  type DayActivity,
} from '../activity/storage';
import type { ExploreItem, WeeklyBookEntry } from '../explore/types';
import { buildCategoryColorMap } from '../graph/layout';
import type { Note } from '../types';

function describeDayBreakdown(day: DayActivity): string {
  const parts: string[] = [];
  if (day.noteCreated > 0) {
    parts.push(
      `${day.noteCreated} ${day.noteCreated === 1 ? 'nota criada' : 'notas criadas'}`,
    );
  }
  if (day.noteUpdated > 0) {
    parts.push(
      `${day.noteUpdated} ${day.noteUpdated === 1 ? 'atualização' : 'atualizações'}`,
    );
  }
  if (day.exploreCreated > 0) {
    parts.push(
      `${day.exploreCreated} ${day.exploreCreated === 1 ? 'no Explore' : 'no Explore'}`,
    );
  }
  return parts.join(' · ');
}

export function ActivitySection({
  notes,
  cats,
  exploreItems,
  weeklyBooks,
  activityEvents,
  goCat,
}: {
  notes: ReadonlyArray<Note>;
  cats: ReadonlyArray<string>;
  exploreItems: ReadonlyArray<ExploreItem>;
  weeklyBooks: ReadonlyArray<WeeklyBookEntry>;
  activityEvents: ReadonlyArray<ActivityEvent>;
  goCat: (cat: string) => void;
}) {
  const summary = useMemo(
    () =>
      buildActivitySummary({
        notes,
        exploreItems,
        weeklyBooks,
        events: activityEvents,
      }),
    [notes, exploreItems, weeklyBooks, activityEvents],
  );

  const [selectedDay, setSelectedDay] = useState<DayActivity | null>(null);
  const [hoveredDay, setHoveredDay] = useState<{
    day: DayActivity;
    leftPct: number;
    topPx: number;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollWidth > el.clientWidth) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [summary.weeks.length]);

  const activeDay = hoveredDay?.day || selectedDay;

  const categoryDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      if (!n.cat) continue;
      counts.set(n.cat, (counts.get(n.cat) || 0) + 1);
    }
    const colorMap = buildCategoryColorMap([...cats], [...notes]);
    const orderedNames = [
      ...cats,
      ...[...counts.keys()].filter((c) => !cats.includes(c)),
    ];
    return orderedNames
      .map((name) => ({
        name,
        count: counts.get(name) || 0,
        color: colorMap.get(name) || '#294638',
      }))
      .filter((seg) => seg.count > 0);
  }, [notes, cats]);

  const totalCategoryNotes = useMemo(
    () => categoryDistribution.reduce((acc, s) => acc + s.count, 0),
    [categoryDistribution],
  );

  // SVG Donut parameters
  const donutSize = 128;
  const donutCenter = donutSize / 2;
  const donutRadius = 47;
  const circumference = 2 * Math.PI * donutRadius;
  const segmentGap = categoryDistribution.length > 1 ? 2.5 : 0;

  let donutOffset = 0;
  const donutSegments = categoryDistribution.map((seg) => {
    const rawLen =
      totalCategoryNotes > 0
        ? (seg.count / totalCategoryNotes) * circumference
        : 0;
    const dashLen = Math.max(1, rawLen - segmentGap);
    const segment = {
      ...seg,
      dashArray: `${dashLen.toFixed(2)} ${(circumference - dashLen).toFixed(2)}`,
      dashOffset: (-donutOffset).toFixed(2),
    };
    donutOffset += rawLen;
    return segment;
  });

  const handleCellEnter = (
    day: DayActivity,
    target: HTMLButtonElement,
  ) => {
    const container = scrollRef.current;
    if (!container) {
      setHoveredDay({ day, leftPct: 50, topPx: 0 });
      return;
    }
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    const rawPct =
      cRect.width > 0
        ? ((tRect.left - cRect.left + tRect.width / 2) / cRect.width) * 100
        : 50;
    const clampedPct = Math.max(14, Math.min(86, rawPct));
    const topPx = Math.max(0, tRect.top - cRect.top);
    setHoveredDay({ day, leftPct: clampedPct, topPx });
  };

  return (
    <section className="sec act-section" aria-labelledby="home-activity-heading">
      <div className="act-sec-head">
        <div>
          <h2 id="home-activity-heading">Sua atividade</h2>
          <p>
            Notas criadas, atualizações e referências cadastradas no Explore nos
            últimos 12 meses.
          </p>
        </div>
        <span className="act-sec-meta">
          {summary.totalLast12Months}{' '}
          {summary.totalLast12Months === 1 ? 'atividade' : 'atividades'} ·{' '}
          {summary.activeDaysLast12Months}{' '}
          {summary.activeDaysLast12Months === 1 ? 'dia ativo' : 'dias ativos'}
        </span>
      </div>

      {/* Main protagonist: 12-month heatmap */}
      <div className="act-card act-heatmap-card">
        <div
          className="act-heatmap-wrap"
          onMouseLeave={() => setHoveredDay(null)}
        >
          {hoveredDay && (
            <div
              className="act-tooltip"
              role="status"
              style={{
                left: `${hoveredDay.leftPct}%`,
                top: `${Math.max(0, hoveredDay.topPx - 8)}px`,
              }}
            >
              <strong>{hoveredDay.day.label}</strong>
              <span>
                {hoveredDay.day.total === 0
                  ? 'Nenhuma atividade'
                  : `${hoveredDay.day.total} ${hoveredDay.day.total === 1 ? 'atividade' : 'atividades'}`}
              </span>
              {hoveredDay.day.total > 0 && (
                <small>{describeDayBreakdown(hoveredDay.day)}</small>
              )}
            </div>
          )}

          <div
            ref={scrollRef}
            className="act-heatmap-scroll"
            aria-label="Mapa de atividades dos últimos 12 meses"
          >
            <div className="act-heatmap-inner">
              <div className="act-months-row" aria-hidden="true">
                <span className="act-wday-spacer" />
                <div
                  className="act-months-track"
                  style={{
                    gridTemplateColumns: `repeat(${summary.weeks.length}, 13px)`,
                  }}
                >
                  {summary.monthLabels.map((m) => (
                    <span
                      key={`${m.label}-${m.weekIndex}`}
                      className="act-month-lbl"
                      style={{ gridColumnStart: m.weekIndex + 1 }}
                    >
                      {m.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="act-grid-body">
                <div className="act-wdays" aria-hidden="true">
                  <span />
                  <span>seg</span>
                  <span />
                  <span>qua</span>
                  <span />
                  <span>sex</span>
                  <span />
                </div>

                <div className="act-weeks" role="grid" aria-label="Dias do ano">
                  {summary.weeks.map((week, wIdx) => (
                    <div key={wIdx} className="act-week-col" role="row">
                      {week.map((day) => {
                        if (!day.inRange) {
                          return (
                            <span
                              key={day.date}
                              className="act-cell is-outside"
                              aria-hidden="true"
                            />
                          );
                        }
                        const isSelected = selectedDay?.date === day.date;
                        const ariaLabel =
                          day.total === 0
                            ? `${day.label}: nenhuma atividade`
                            : `${day.label}: ${day.total} ${day.total === 1 ? 'atividade' : 'atividades'} (${describeDayBreakdown(day)})`;

                        return (
                          <button
                            key={day.date}
                            type="button"
                            role="gridcell"
                            className={
                              `act-cell lv-${day.level}` +
                              (day.isToday ? ' is-today' : '') +
                              (isSelected ? ' is-selected' : '')
                            }
                            aria-label={ariaLabel}
                            aria-pressed={isSelected}
                            onMouseEnter={(e) =>
                              handleCellEnter(day, e.currentTarget)
                            }
                            onFocus={(e) =>
                              handleCellEnter(day, e.currentTarget)
                            }
                            onBlur={() => setHoveredDay(null)}
                            onClick={(e) => {
                              setSelectedDay((prev) =>
                                prev?.date === day.date ? null : day,
                              );
                              handleCellEnter(day, e.currentTarget);
                            }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="act-heatmap-foot">
          <div className="act-day-readout" role="status" aria-live="polite">
            {activeDay ? (
              <>
                <strong>{activeDay.label}</strong>
                <span>
                  {' · '}
                  {activeDay.total === 0
                    ? 'Nenhuma atividade registrada'
                    : `${activeDay.total} ${activeDay.total === 1 ? 'atividade' : 'atividades'} (${describeDayBreakdown(activeDay)})`}
                </span>
              </>
            ) : summary.totalLast12Months === 0 ? (
              <span>
                Nenhuma atividade registrada ainda. Crie uma nota ou cadastre
                uma referência no Explore para iniciar seu histórico.
              </span>
            ) : (
              <span>
                Passe o mouse ou toque em um dia para consultar os detalhes.
              </span>
            )}
          </div>

          <div className="act-legend" aria-label="Legenda de intensidade">
            <span>Menos</span>
            <i className="act-cell lv-0" aria-hidden="true" />
            <i className="act-cell lv-1" aria-hidden="true" />
            <i className="act-cell lv-2" aria-hidden="true" />
            <i className="act-cell lv-3" aria-hidden="true" />
            <i className="act-cell lv-4" aria-hidden="true" />
            <span>Mais</span>
          </div>
        </div>
      </div>

      {/* Complementary minimalist charts */}
      <div className="act-subgrid">
        <div className="act-card act-subcard">
          <div className="act-subcard-head">
            <h3>Últimos 7 dias</h3>
            <span className="act-subcard-meta">
              {summary.totalLast7Days}{' '}
              {summary.totalLast7Days === 1 ? 'atividade' : 'atividades'}
            </span>
          </div>

          {summary.totalLast7Days === 0 ? (
            <div className="act-sub-empty">
              <div className="act-bars-baseline" aria-hidden="true">
                {summary.last7Days.map((d) => (
                  <div
                    key={d.date}
                    className={'act-bar-col' + (d.isToday ? ' is-today' : '')}
                  >
                    <div className="act-bar-track">
                      <span className="act-bar-zero" />
                    </div>
                    <span className="act-bar-day">{d.weekday}</span>
                  </div>
                ))}
              </div>
              <p>Nenhuma atividade registrada nos últimos sete dias.</p>
            </div>
          ) : (
            <div
              className="act-bars"
              role="img"
              aria-label={`Atividade dos últimos 7 dias: ${summary.totalLast7Days} atividades no total`}
            >
              {summary.last7Days.map((d) => {
                const heightPct =
                  d.total > 0 && summary.maxLast7Days > 0
                    ? Math.max(14, Math.round((d.total / summary.maxLast7Days) * 100))
                    : 0;
                return (
                  <div
                    key={d.date}
                    className={'act-bar-col' + (d.isToday ? ' is-today' : '')}
                    title={`${d.label}: ${d.total} ${d.total === 1 ? 'atividade' : 'atividades'}`}
                  >
                    <span className="act-bar-val">
                      {d.total > 0 ? d.total : ''}
                    </span>
                    <div className="act-bar-track">
                      {d.total > 0 ? (
                        <span
                          className="act-bar-fill"
                          style={{ height: `${heightPct}%` }}
                        />
                      ) : (
                        <span className="act-bar-zero" />
                      )}
                    </div>
                    <span className="act-bar-day">
                      {d.weekday}
                      {d.isToday && <i className="act-today-dot" aria-label="Hoje" />}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="act-card act-subcard">
          <div className="act-subcard-head">
            <h3>Distribuição por categoria</h3>
            <span className="act-subcard-meta">
              {totalCategoryNotes}{' '}
              {totalCategoryNotes === 1 ? 'nota na Biblioteca' : 'notas na Biblioteca'}
            </span>
          </div>

          {categoryDistribution.length === 0 ? (
            <div className="act-donut-empty">
              <svg
                width={donutSize}
                height={donutSize}
                viewBox={`0 0 ${donutSize} ${donutSize}`}
                aria-hidden="true"
              >
                <circle
                  cx={donutCenter}
                  cy={donutCenter}
                  r={donutRadius}
                  fill="none"
                  stroke="rgba(37, 43, 39, 0.1)"
                  strokeWidth="15"
                  strokeDasharray="4 4"
                />
                <text
                  x={donutCenter}
                  y={donutCenter + 4}
                  textAnchor="middle"
                  className="act-donut-total"
                >
                  0
                </text>
              </svg>
              <p>Nenhuma nota cadastrada na Biblioteca ainda.</p>
            </div>
          ) : (
            <div className="act-donut-wrap">
              <svg
                width={donutSize}
                height={donutSize}
                viewBox={`0 0 ${donutSize} ${donutSize}`}
                className="act-donut-svg"
                role="img"
                aria-label={`Distribuição das ${totalCategoryNotes} notas da Biblioteca entre ${categoryDistribution.length} categorias`}
              >
                <circle
                  cx={donutCenter}
                  cy={donutCenter}
                  r={donutRadius}
                  fill="none"
                  stroke="rgba(37, 43, 39, 0.06)"
                  strokeWidth="15"
                />
                <g transform={`rotate(-90 ${donutCenter} ${donutCenter})`}>
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.name}
                      cx={donutCenter}
                      cy={donutCenter}
                      r={donutRadius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="15"
                      strokeLinecap="butt"
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                    />
                  ))}
                </g>
                <text
                  x={donutCenter}
                  y={donutCenter - 2}
                  textAnchor="middle"
                  className="act-donut-total"
                >
                  {totalCategoryNotes}
                </text>
                <text
                  x={donutCenter}
                  y={donutCenter + 15}
                  textAnchor="middle"
                  className="act-donut-sub"
                >
                  {totalCategoryNotes === 1 ? 'nota' : 'notas'}
                </text>
              </svg>

              <ul className="act-donut-legend">
                {categoryDistribution.map((seg) => (
                  <li key={seg.name}>
                    <button
                      type="button"
                      className="act-donut-leg-btn"
                      onClick={() => goCat(seg.name)}
                    >
                      <span
                        className="act-donut-dot"
                        style={{ backgroundColor: seg.color }}
                        aria-hidden="true"
                      />
                      <span className="act-donut-name">{seg.name}</span>
                      <span className="act-donut-count">{seg.count}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
