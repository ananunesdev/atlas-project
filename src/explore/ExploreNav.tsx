import type { ExploreSectionId, ExploreSectionTab } from './types';

export function ExploreNav({
  sections,
  activeSection,
  onSelectSection,
  savedCount,
}: {
  sections: ReadonlyArray<ExploreSectionTab>;
  activeSection: ExploreSectionId;
  onSelectSection: (section: ExploreSectionId) => void;
  savedCount: number;
}) {
  return (
    <nav className="ex-nav" aria-label="Áreas do Explore">
      {sections.map((section) => {
        const isActive = section.id === activeSection;
        const countLabel =
          section.id === 'collection' && savedCount > 0 ? savedCount : null;
        return (
          <button
            key={section.id}
            type="button"
            className={'ex-nav-btn' + (isActive ? ' on' : '')}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelectSection(section.id)}
          >
            <span>{section.label}</span>
            {countLabel !== null && (
              <span className="ex-nav-count">{countLabel}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
