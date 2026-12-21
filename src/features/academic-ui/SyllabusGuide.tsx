import type { SyllabusGuide as Guide } from '../../../shared/types';

export function SyllabusGuide({ guide }: { guide?: Guide }) {
  if (!guide || (!guide.sections.length && !guide.pending.length)) return null;
  return (
    <details className="other-readers" style={{ overflowWrap: 'anywhere', maxWidth: '100%', minWidth: 0 }}>
      <summary style={{ cursor: 'pointer' }}>
        Syllabus notes{guide.pending.length ? ' · ' + guide.pending.length + ' without confirmed dates' : ''}
      </summary>
      <p>These details come from the original file. They stay separate from your calendar and grades.</p>
      {guide.pending.length > 0 && (
        <section>
          <strong>Dates to confirm</strong>
          {guide.pending.map((a, i) => (
            <details key={i}>
              <summary style={{ cursor: 'pointer' }}>
                {a.title}
                {a.weightPercent !== null ? ' · ' + a.weightPercent + '%' : ''}
              </summary>
              <p>{a.source || 'Check the original document.'}</p>
            </details>
          ))}
        </section>
      )}
      {guide.sections.map(({ title, lines }, i) => (
        <details key={i}>
          <summary style={{ cursor: 'pointer' }}>
            {title} ({lines.length})
          </summary>
          <ul style={{ paddingInlineStart: '1.2rem', lineHeight: 1.6 }}>
            {lines.map((line, j) => (
              <li key={j}>{line}</li>
            ))}
          </ul>
        </details>
      ))}
    </details>
  );
}
