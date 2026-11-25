import { storeName } from "@lib/store-brand"
export type HeroLogoVariant =
  | "asterisco"
  | "sello"
  | "estrella"
  | "sol"
  | "doble"
  | "vinilo"
  | "liquido"
  | "tinta"

type Props = {
  variant?: HeroLogoVariant
  speed?: number
  label?: string
}

const HeroLogo = ({
  variant = "tinta",
  speed = 12,
  label = `${storeName} · Librería independiente · Bogotá · `,
}: Props) => {
  const dur = `${speed}s`

  if (variant === "sello") {
    return (
      <span className="hero-logo hero-logo--sello" aria-hidden="true">
        <svg
          viewBox="0 0 200 200"
          className="hero-logo__svg"
          style={{ animationDuration: dur }}
        >
          <defs>
            <path
              id="hl-circle"
              d="M 100,100 m -78,0 a 78,78 0 1,1 156,0 a 78,78 0 1,1 -156,0"
            />
          </defs>
          <circle
            cx="100"
            cy="100"
            r="92"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.8"
            opacity="0.45"
          />
          <circle
            cx="100"
            cy="100"
            r="64"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.8"
            opacity="0.45"
          />
          <text className="hero-logo__text" fontSize="14" letterSpacing="3">
            <textPath href="#hl-circle" startOffset="0">
              {label.repeat(2)}
            </textPath>
          </text>
          <text
            x="100"
            y="108"
            textAnchor="middle"
            className="hero-logo__center"
            fontSize="44"
          >
            ✺
          </text>
        </svg>
      </span>
    )
  }

  if (variant === "estrella") {
    const pts = []
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12
      const r = i % 2 === 0 ? 92 : 38
      pts.push(`${100 + Math.cos(a) * r},${100 + Math.sin(a) * r}`)
    }
    return (
      <span className="hero-logo hero-logo--estrella" aria-hidden="true">
        <svg
          viewBox="0 0 200 200"
          className="hero-logo__svg"
          style={{ animationDuration: dur }}
        >
          <polygon
            points={pts.join(" ")}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="100" cy="100" r="14" fill="currentColor" />
        </svg>
      </span>
    )
  }

  if (variant === "sol") {
    const rays = []
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16
      const r1 = 36
      const r2 = i % 2 === 0 ? 94 : 70
      rays.push(
        <line
          key={i}
          x1={100 + Math.cos(a) * r1}
          y1={100 + Math.sin(a) * r1}
          x2={100 + Math.cos(a) * r2}
          y2={100 + Math.sin(a) * r2}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      )
    }
    return (
      <span className="hero-logo hero-logo--sol" aria-hidden="true">
        <svg
          viewBox="0 0 200 200"
          className="hero-logo__svg"
          style={{ animationDuration: dur }}
        >
          {rays}
          <circle cx="100" cy="100" r="26" fill="currentColor" />
        </svg>
      </span>
    )
  }

  if (variant === "doble") {
    return (
      <span className="hero-logo hero-logo--doble" aria-hidden="true">
        <span
          className="hero-logo__layer hero-logo__layer--out"
          style={{ animationDuration: dur }}
        >
          ✺
        </span>
        <span
          className="hero-logo__layer hero-logo__layer--in"
          style={{ animationDuration: `${speed * 0.66}s` }}
        >
          ✱
        </span>
      </span>
    )
  }

  if (variant === "vinilo") {
    return (
      <span className="hero-logo hero-logo--vinilo" aria-hidden="true">
        <svg
          viewBox="0 0 200 200"
          className="hero-logo__svg"
          style={{ animationDuration: dur }}
        >
          <circle cx="100" cy="100" r="96" fill="currentColor" opacity="0.06" />
          <circle
            cx="100"
            cy="100"
            r="80"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.6"
            opacity="0.4"
          />
          <circle
            cx="100"
            cy="100"
            r="62"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.6"
            opacity="0.4"
          />
          <circle
            cx="100"
            cy="100"
            r="44"
            fill="none"
            stroke="currentColor"
            strokeWidth="0.6"
            opacity="0.4"
          />
          <circle cx="100" cy="100" r="30" fill="currentColor" />
          <circle cx="100" cy="100" r="4" fill="var(--bg)" />
          <circle cx="100" cy="22" r="3" fill="currentColor" />
        </svg>
      </span>
    )
  }

  if (variant === "tinta") {
    // Gota de tinta del original de Claude Design (#2 · A1): lágrima colgante
    // con un satélite que sube y vuelve, unidos por un filamento con filtro goo.
    const uid = "hl-ink"
    return (
      <span
        className="hero-logo hero-logo--liquido hero-logo--tinta"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 200 200"
          className="hero-logo__svg hero-logo__svg--noSpin"
        >
          <defs>
            <filter
              id={uid}
              x="-50%"
              y="-50%"
              width="200%"
              height="200%"
            >
              <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
              <feColorMatrix
                in="blur"
                type="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -12"
              />
            </filter>
            <radialGradient id="hl-ink-grad" cx="40%" cy="32%" r="70%">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.65" />
              <stop offset="60%" stopColor="currentColor" stopOpacity="1" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="1" />
            </radialGradient>
          </defs>
          <g filter={`url(#${uid})`} fill="currentColor">
            <path>
              <animate
                attributeName="d"
                dur={dur}
                repeatCount="indefinite"
                values="
                  M100,40 C140,40 158,72 158,104 C158,138 132,168 100,168 C68,168 42,138 42,104 C42,72 60,40 100,40 Z;
                  M100,30 C146,38 162,78 156,114 C150,148 126,172 96,168 C64,164 40,134 44,100 C48,68 64,28 100,30 Z;
                  M100,46 C138,42 162,72 160,108 C158,142 132,166 98,164 C66,162 42,136 44,104 C46,72 64,50 100,46 Z;
                  M100,40 C140,40 158,72 158,104 C158,138 132,168 100,168 C68,168 42,138 42,104 C42,72 60,40 100,40 Z"
              />
            </path>
            <circle r="9" cx="100" cy="22">
              <animate
                attributeName="cy"
                dur={dur}
                repeatCount="indefinite"
                values="22; 8; 40; 22"
                keyTimes="0; 0.4; 0.75; 1"
              />
              <animate
                attributeName="r"
                dur={dur}
                repeatCount="indefinite"
                values="9; 5; 12; 9"
                keyTimes="0; 0.4; 0.75; 1"
              />
            </circle>
            <ellipse cx="100" ry="14" rx="3">
              <animate
                attributeName="cy"
                dur={dur}
                repeatCount="indefinite"
                values="36; 24; 48; 36"
                keyTimes="0; 0.4; 0.75; 1"
              />
              <animate
                attributeName="ry"
                dur={dur}
                repeatCount="indefinite"
                values="14; 22; 8; 14"
                keyTimes="0; 0.4; 0.75; 1"
              />
              <animate
                attributeName="rx"
                dur={dur}
                repeatCount="indefinite"
                values="3; 1.5; 4; 3"
                keyTimes="0; 0.4; 0.75; 1"
              />
            </ellipse>
          </g>
          <ellipse
            cx="82"
            cy="78"
            rx="20"
            ry="10"
            fill="var(--bg)"
            opacity="0.32"
            transform="rotate(-22 82 78)"
          />
          <circle cx="118" cy="68" r="3" fill="var(--bg)" opacity="0.55" />
        </svg>
      </span>
    )
  }

  if (variant === "liquido") {
    // Mancha líquida del original: núcleo que cambia de forma y tres gotas en órbita.
    const uid = "hl-goo"
    return (
      <span className="hero-logo hero-logo--liquido" aria-hidden="true">
        <svg
          viewBox="0 0 200 200"
          className="hero-logo__svg hero-logo__svg--noSpin"
        >
          <defs>
            <filter
              id={uid}
              x="-50%"
              y="-50%"
              width="200%"
              height="200%"
            >
              <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
              <feColorMatrix
                in="blur"
                type="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
                result="goo"
              />
              <feComposite in="SourceGraphic" in2="goo" operator="atop" />
            </filter>
          </defs>
          <g filter={`url(#${uid})`} fill="currentColor">
            <path className="hl-liq__core">
              <animate
                attributeName="d"
                dur={dur}
                repeatCount="indefinite"
                values="
                  M100,40 C140,40 160,70 160,100 C160,130 140,160 100,160 C60,160 40,130 40,100 C40,70 60,40 100,40 Z;
                  M100,34 C150,44 168,78 158,108 C148,138 122,166 92,158 C58,150 32,118 42,90 C52,62 70,30 100,34 Z;
                  M100,46 C134,38 170,68 164,104 C158,140 130,166 96,162 C58,158 36,124 42,90 C48,60 72,46 100,46 Z;
                  M100,40 C140,40 160,70 160,100 C160,130 140,160 100,160 C60,160 40,130 40,100 C40,70 60,40 100,40 Z"
              />
            </path>
            <circle r="16" cx="100" cy="22">
              <animateTransform
                attributeName="transform"
                type="rotate"
                from="0 100 100"
                to="360 100 100"
                dur={dur}
                repeatCount="indefinite"
              />
              <animate
                attributeName="r"
                values="14;22;14"
                dur={`${speed * 0.5}s`}
                repeatCount="indefinite"
              />
            </circle>
            <circle r="10" cx="100" cy="178">
              <animateTransform
                attributeName="transform"
                type="rotate"
                from="0 100 100"
                to="-360 100 100"
                dur={`${speed * 0.85}s`}
                repeatCount="indefinite"
              />
              <animate
                attributeName="r"
                values="8;14;8"
                dur={`${speed * 0.7}s`}
                repeatCount="indefinite"
              />
            </circle>
            <circle r="6" cx="22" cy="100">
              <animateTransform
                attributeName="transform"
                type="rotate"
                from="0 100 100"
                to="360 100 100"
                dur={`${speed * 1.4}s`}
                repeatCount="indefinite"
              />
            </circle>
          </g>
          <ellipse
            cx="86"
            cy="78"
            rx="14"
            ry="8"
            fill="var(--bg)"
            opacity="0.35"
            transform="rotate(-25 86 78)"
          />
        </svg>
      </span>
    )
  }

  return (
    <span
      className="hero-logo hero-logo--asterisco"
      style={{ animationDuration: dur }}
      aria-hidden="true"
    >
      ✺
    </span>
  )
}

export default HeroLogo
