// Decorative bar pattern from the design (same widths on screen and on the bill copy).
const PATTERN = [3,1,2,1,1,3,2,1,1,2,3,1,1,1,2,2,1,3,1,2,1,1,3,1,2,1,2,3,1,1,2,1,3,1,1,2,1,2,1,3,1,1,2,1,3,2,1,1]

export function Bars({ height, color, stretch }: { height: number; color: string; stretch?: boolean }) {
  return (
    <div aria-hidden="true" style={{ display: 'flex', alignItems: stretch ? 'stretch' : undefined, height, gap: 2 }}>
      {PATTERN.map((w, i) => <div key={i} style={{ width: w, background: color }} />)}
    </div>
  )
}
