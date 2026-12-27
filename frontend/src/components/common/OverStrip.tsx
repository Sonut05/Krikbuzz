/* Decorative illustration of one over, delivery by delivery. Not match data. */
const BALLS = ['1', '•', '4', '2', 'W', '6'];

export function OverStrip() {
  return (
    <div className="kb-over" aria-hidden="true">
      <span className="kb-over-label">Ball by ball</span>
      {BALLS.map((ball, i) => (
        <span key={i} className="kb-ball" data-ball={ball} style={{ animationDelay: `${i * 0.7}s` }}>
          {ball}
        </span>
      ))}
    </div>
  );
}
