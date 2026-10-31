type Props = {
  size?: string
  color?: string
  speed?: number
}

const LiquidDot = ({
  size = "0.78em",
  color = "var(--accent)",
  speed = 7,
}: Props) => {
  const dur = `${speed}s`
  return (
    <span
      className="liquid-dot"
      aria-hidden="true"
      style={{ width: size, height: size, color }}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
        <path fill="currentColor">
          <animate
            attributeName="d"
            dur={dur}
            repeatCount="indefinite"
            values="
              M50,8 C72,8 92,26 92,50 C92,72 72,92 50,92 C28,92 8,72 8,50 C8,26 28,8 50,8 Z;
              M52,6 C78,12 96,32 90,56 C84,80 60,96 38,90 C16,84 4,58 12,36 C20,16 32,2 52,6 Z;
              M50,10 C68,4 94,20 92,46 C90,72 74,94 48,92 C24,90 6,68 10,44 C14,22 30,14 50,10 Z;
              M48,8 C72,6 92,28 90,52 C88,76 70,92 46,90 C22,88 8,68 10,46 C12,24 28,10 48,8 Z;
              M50,8 C72,8 92,26 92,50 C92,72 72,92 50,92 C28,92 8,72 8,50 C8,26 28,8 50,8 Z"
          />
        </path>
        <ellipse
          cx="38"
          cy="36"
          rx="10"
          ry="6"
          fill="var(--bg)"
          opacity="0.32"
          transform="rotate(-25 38 36)"
        />
      </svg>
    </span>
  )
}

export default LiquidDot
