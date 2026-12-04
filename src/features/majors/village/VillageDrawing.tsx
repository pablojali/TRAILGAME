/**
 * The Major Village drawn in code (owner request, 4 December 2026), until the owner's picture is in
 * `assets/ui/backgrounds/major-village.*`: mountains at dusk, the expo tents, the tables around the
 * fire, the podium stage and the start/finish arch with the course board. Its places match the
 * default scene's hotspots (village.ts). Cosmetic only.
 */
const W = 2100
const H = 900

function Tent({ x, y, w, color }: { x: number; y: number; w: number; color: string }) {
  const h = w * 0.55
  return (
    <g>
      <polygon points={`${x - w / 2},${y} ${x},${y - h} ${x + w / 2},${y}`} fill={color} />
      <polygon points={`${x - w / 2},${y} ${x},${y - h} ${x - w / 6},${y}`} fill="rgb(0 0 0 / 0.18)" />
      <rect x={x - w / 2} y={y} width={w} height={h * 0.55} fill={color} />
      <rect x={x - w / 5} y={y + h * 0.08} width={(w * 2) / 5} height={h * 0.47} fill="rgb(20 14 10 / 0.75)" />
      <line x1={x} y1={y - h} x2={x} y2={y - h - 26} stroke="#d9cbb0" strokeWidth="4" />
      <polygon points={`${x},${y - h - 26} ${x + 30},${y - h - 18} ${x},${y - h - 10}`} fill="#f2b33d" />
    </g>
  )
}

function Table({ x, y }: { x: number; y: number }) {
  return (
    <g fill="#5b3a22">
      <rect x={x - 70} y={y} width="140" height="12" rx="3" />
      <rect x={x - 60} y={y + 12} width="8" height="34" />
      <rect x={x + 52} y={y + 12} width="8" height="34" />
      <rect x={x - 80} y={y + 30} width="40" height="8" rx="3" />
      <rect x={x + 40} y={y + 30} width="40" height="8" rx="3" />
    </g>
  )
}

export function VillageDrawing({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="village-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d2b4a" />
          <stop offset="0.55" stopColor="#c76b4a" />
          <stop offset="0.8" stopColor="#f0b267" />
        </linearGradient>
        <linearGradient id="village-ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3f5a34" />
          <stop offset="1" stopColor="#1d2a18" />
        </linearGradient>
        <radialGradient id="village-fire" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="rgb(255 190 90 / 0.75)" />
          <stop offset="1" stopColor="rgb(255 150 60 / 0)" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill="url(#village-sky)" />
      {/* The mountains. */}
      <polygon
        points={`0,520 180,330 330,420 520,220 700,400 860,300 1050,170 1240,360 1420,260 1600,380 1780,210 1960,350 ${W},300 ${W},600 0,600`}
        fill="#4b4466"
      />
      <polygon points="1050,170 1000,230 1030,225 1060,250 1100,215" fill="#efe9f2" />
      <polygon points="520,220 480,270 515,262 545,280 575,255" fill="#efe9f2" />
      <polygon points="1780,210 1740,262 1772,255 1800,275 1830,250" fill="#efe9f2" />
      <polygon points={`0,600 240,470 460,540 720,450 980,540 1240,460 1500,540 1760,450 ${W},520 ${W},660 0,660`} fill="#2e3f2c" />
      <rect y="600" width={W} height={H - 600} fill="url(#village-ground)" />
      {/* A string of flags over the village. */}
      <path d="M 40 420 Q 1050 520 2060 420" fill="none" stroke="#2a2a2a" strokeWidth="3" />
      {Array.from({ length: 40 }, (_, i) => {
        const x = 60 + i * 50
        const y = 420 + 100 * (1 - ((x - 1050) / 1010) ** 2) * 0.98
        return <polygon key={i} points={`${x},${y} ${x + 22},${y} ${x + 11},${y + 26}`} fill={['#e4572e', '#f2b33d', '#29a39b', '#f4f1e8'][i % 4]} />
      })}
      {/* The expo. */}
      <Tent x={150} y={600} w={180} color="#e4572e" />
      <Tent x={330} y={590} w={220} color="#f4f1e8" />
      <Tent x={520} y={605} w={170} color="#29a39b" />
      <rect x={250} y={660} width="160" height="36" rx="6" fill="#1f1a16" />
      <text x={330} y={686} textAnchor="middle" fill="#f2b33d" fontFamily="sans-serif" fontSize="22" fontWeight="800">
        EXPO
      </text>
      {/* The tables around the fire. */}
      <circle cx={800} cy={650} r={190} fill="url(#village-fire)" />
      <Table x={660} y={640} />
      <Table x={950} y={640} />
      <Table x={800} y={720} />
      <polygon points="770,650 800,560 830,650" fill="#f2b33d" />
      <polygon points="785,650 800,595 815,650" fill="#fff0b8" />
      <rect x={760} y={646} width="80" height="12" rx="5" fill="#4a2e1a" />
      {/* The podium stage. */}
      <rect x={1130} y={600} width="340" height="40" fill="#2b2b33" />
      <rect x={1150} y={380} width="12" height="220" fill="#2b2b33" />
      <rect x={1438} y={380} width="12" height="220" fill="#2b2b33" />
      <rect x={1150} y={380} width="300" height="60" fill="#1f1a16" />
      <text x={1300} y={420} textAnchor="middle" fill="#f2b33d" fontFamily="sans-serif" fontSize="30" fontWeight="800">
        PODIUM
      </text>
      <rect x={1255} y={520} width="90" height="80" fill="#f4f1e8" />
      <rect x={1165} y={550} width="90" height="50" fill="#d9d4c7" />
      <rect x={1345} y={565} width="90" height="35" fill="#cbbfa8" />
      <text x={1300} y={575} textAnchor="middle" fill="#1f1a16" fontFamily="sans-serif" fontSize="36" fontWeight="800">
        1
      </text>
      {/* The start/finish arch and the course board. */}
      <path d="M 1640 640 L 1640 430 Q 1640 380 1690 380 L 1960 380 Q 2010 380 2010 430 L 2010 640" fill="none" stroke="#e4572e" strokeWidth="34" />
      <text x={1825} y={393} textAnchor="middle" fill="#f4f1e8" fontFamily="sans-serif" fontSize="26" fontWeight="800">
        START · FINISH
      </text>
      <rect x={1730} y={480} width="190" height="120" rx="6" fill="#f4f1e8" />
      <polyline points="1745,580 1775,540 1800,560 1830,500 1860,545 1885,520 1905,580" fill="none" stroke="#e4572e" strokeWidth="5" />
      <rect x={1815} y={600} width="10" height="44" fill="#5b3a22" />
    </svg>
  )
}
