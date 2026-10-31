type Props = { text: string }

const SplitChars = ({ text }: Props) => (
  <>
    {text.split("").map((c, i) => (
      <span
        className="split-char"
        key={i}
        style={{ transitionDelay: `${i * 28}ms` }}
      >
        {c === " " ? " " : c}
      </span>
    ))}
  </>
)

export default SplitChars
