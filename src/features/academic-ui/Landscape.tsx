import { memo } from 'react';

// A small, self-contained scene that scales with the header. The trees use
// deterministic positions so a context refresh never shifts the landscape.
export const Landscape = memo(function Landscape() {
  const forest = (x: number, y: number, w: number, rise: number, n: number, color: string, height: number) => (
    <g fill={color}>
      {Array.from({ length: n }, (_, i) => {
        const t = i / n,
          scale = (height * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(i * 91.13)))) / 40;
        return (
          <use
            key={i}
            href="#pine"
            transform={
              'translate(' +
              (x + w * t) +
              ' ' +
              (y - rise * t + Math.sin(i * 52) * 2) +
              ') scale(' +
              scale +
              ')'
            }
          />
        );
      })}
    </g>
  );
  return (
    <svg className="landscape" viewBox="0 0 820 250" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#c7c5ff" />
          <stop offset=".52" stopColor="#ffddd6" />
          <stop offset=".72" stopColor="#fff0da" />
        </linearGradient>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="#ffe6db" />
          <stop offset="1" stopColor="#aba2f2" />
        </linearGradient>
        <linearGradient id="mist">
          <stop stopColor="var(--haze)" />
          <stop offset=".3" stopColor="var(--haze)" stopOpacity=".87" />
          <stop offset=".7" stopColor="var(--haze)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="#fff4d4" />
          <stop offset="1" stopColor="#ffdfbc" stopOpacity="0" />
        </radialGradient>
        <path id="pine" d="M-1 1v-5l-8 1 5-8-3 1 4-9-2 1 3-9-1 1 3-15 4 16-2-1 4 10-3-2 5 10-3-1 5 7-9-1v5z" />
        <path
          id="bird"
          d="M-8 -3Q-2 -3 0 1Q2 -4 7 -5"
          stroke="#5b5299"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
      </defs>
      <path fill="url(#sky)" d="M0 0H820V250H0z" />
      <circle cx="536" cy="103" r="156" fill="url(#glow)" />
      <circle cx="536" cy="103" r="46" fill="#fff9dc" />
      <g fill="#fff" opacity=".46">
        <path d="M318 64q38-4 48-9t44 1q24-5 33 2l33 3zM590 84l62-4q22-11 47-3l57 4zM508 124l65-6 57 4zM623 33l71-6 47 5z" />
      </g>
      <use href="#bird" transform="translate(455 60) rotate(-7)" />
      <use href="#bird" transform="translate(429 75) scale(.68)" />
      <use href="#bird" transform="translate(478 73) scale(.52)" />
      <path
        fill="#c2b4eb"
        d="M0 86 250 60 366 121 421 92 443 99 455 95 510 124 536 120 558 126 613 98 638 93 673 71 700 74 820 32V186H0z"
      />
      <path
        fill="#ac9ae2"
        d="M0 66 240 56 324 76 366 103 398 107 460 140 540 160 597 142 636 127 662 111 692 112 732 91 820 65V183H0z"
      />
      <path
        fill="#8d81cf"
        d="M0 100 276 71 311 86 344 94 419 135 456 144 522 171H0zM543 172l75-30 33-2 41-17 27-20 38-11 34-28 29-9v117z"
      />
      <path fill="url(#lake)" d="M0 170H820V250H0z" />
      <g stroke="#fff5d7" strokeWidth="2" strokeLinecap="round" opacity=".75">
        <path d="M515 174h44m-25 5h37m-58 4h33m-25 8h51m-69 7h32m-5 8h21m-32 13h16" />
      </g>
      <path fill="#796fbc" d="M0 87 257 96l85 23 42 24 96 28 14 6H0zM820 88l-125 48-35 15-55 14-28 11h243z" />
      {forest(602, 170, 219, 81, 86, '#796fbc', 19)}
      {forest(301, 114, 166, -61, 62, '#796fbc', 17)}
      <path
        fill="#6055a7"
        d="M820 112q-37 25-72 32t-67 24l-70 20h209zM0 89l217 34 100 24 49 21 69 16 23 5H0z"
      />
      {forest(641, 184, 179, 58, 61, '#6055a7', 32)}
      {forest(208, 126, 198, -62, 63, '#6055a7', 31)}
      <path
        fill="#49408b"
        d="M820 137l-56 35-60 12-33 12-80 11-48 19 60-3 28 8-25 19h214zM0 148l267 4 70 40 76 12 60 16-81 5 44 14 36 11H0z"
      />
      {forest(626, 210, 201, 55, 46, '#49408b', 58)}
      {forest(266, 169, 138, -48, 38, '#49408b', 50)}
      <g transform="translate(637 165)">
        <path fill="#4b397c" d="M3 16 18 0l32 4 15 18-2 23H3z" />
        <path fill="#9377be" d="M4 17 18 1l13 19v21H4z" />
        <path fill="#382d70" d="M39 8V-4h5v15M-3 22 17-2l35 3 19 23H33L17 5 1 24Z" />
        <path fill="#ffe8aa" d="M14 15h6v6h-6zm-5 12h6v9H9zm10 0h6v9h-6zm19 1h6v7h-6zm12 0h6v7h-6z" />
      </g>
      <path
        fill="#332967"
        d="M820 168 770 190 735 192 692 212 646 211 592 237 526 250H820zM36 186l201-11 77 28 41 8 76 39H0z"
      />
      {forest(710, 218, 115, 39, 19, '#332967', 83)}
      {forest(264, 199, 97, -36, 17, '#332967', 68)}
      <g fill="#302864">
        <use href="#pine" transform="translate(782 195) scale(3.8)" />
        <use href="#pine" transform="translate(746 211) scale(2.5)" />
        <use href="#pine" transform="translate(811 196) scale(3.1)" />
        <use href="#pine" transform="translate(310 212) scale(2.6)" />
      </g>
      <path fill="url(#mist)" d="M0 0H820V250H0z" />
    </svg>
  );
});
