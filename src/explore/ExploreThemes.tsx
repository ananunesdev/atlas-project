import type { ExploreTheme, ExploreThemeId } from './types';

export function ExploreThemes({
  themes,
  activeThemeId,
  itemCounts,
  onSelectTheme,
}: {
  themes: ReadonlyArray<ExploreTheme>;
  activeThemeId: ExploreThemeId | null;
  itemCounts: Record<ExploreThemeId, number>;
  onSelectTheme: (themeId: ExploreThemeId | null) => void;
}) {
  return (
    <section className="ex-section" aria-labelledby="ex-themes-heading">
      <div className="ex-sec-head">
        <div>
          <h2 id="ex-themes-heading">Explorar por temas</h2>
          <p className="ex-sec-sub">
            Selecione um tema para filtrar os conteúdos demonstrativos abaixo.
          </p>
        </div>
        {activeThemeId && (
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => onSelectTheme(null)}
          >
            Ver todos os temas
          </button>
        )}
      </div>

      <div className="ex-themes-grid">
        {themes.map((theme) => {
          const isActive = activeThemeId === theme.id;
          const count = itemCounts[theme.id] || 0;
          return (
            <button
              key={theme.id}
              type="button"
              className={'ex-theme-card' + (isActive ? ' on' : '')}
              aria-pressed={isActive}
              onClick={() => onSelectTheme(isActive ? null : theme.id)}
            >
              <div className="ex-theme-top">
                <span className="ex-theme-name">{theme.name}</span>
                <span className="ex-theme-count">{count}</span>
              </div>
              <span className="ex-theme-sub">{theme.subtitle}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
