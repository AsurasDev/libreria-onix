"use client"

import { useState } from "react"

type Props = {
  src?: string
  alt: string
  shape: "circle" | "rounded"
  size?: number
  label?: string
  className?: string
}

const ImageSlot = ({ src, alt, shape, size, label, className }: Props) => {
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(src) && !failed
  return (
    <span
      className={`image-slot image-slot--${shape}${className ? ` ${className}` : ""}`}
      style={size ? { width: size, height: size } : undefined}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img loading="lazy" decoding="async" src={src} alt={alt} onError={() => setFailed(true)} />
      ) : (
        <span className="image-slot__placeholder" role="img" aria-label={alt}>
          {label ?? (shape === "circle" ? "Foto" : "Logo")}
        </span>
      )}
    </span>
  )
}

export default ImageSlot
