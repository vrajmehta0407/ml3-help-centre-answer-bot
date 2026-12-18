interface OrbMascotProps {
  size?: "sm" | "md" | "lg";
  withHelloBubble?: boolean;
  className?: string;
}

export function OrbMascot({
  size = "lg",
  withHelloBubble = false,
  className = "",
}: OrbMascotProps) {
  const px = size === "sm" ? 32 : size === "md" ? 96 : 168;

  return (
    <div
      className={`orb-wrapper orb-${size} ${className}`}
      style={{ width: px, height: px }}
      aria-hidden="true"
    >
      {withHelloBubble && <div className="orb-hello-bubble">Hello!</div>}
      <div className="orb-sphere">
        <div className="orb-highlight" />
        <div className="orb-eyes">
          <svg
            viewBox="0 0 64 28"
            className="orb-eyes-svg"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M10 23C9.2 17 12.2 7.5 16.5 6C20.5 4.8 23.2 14.5 23.8 21.5C24 23.5 21.6 24.4 19.6 23.4C17.6 22.4 15.2 21.8 12.4 23.5C11 24.3 10.2 23.8 10 23Z"
              fill="#FFFFFF"
            />
            <path
              d="M40.2 21.5C40.8 14.5 43.5 4.8 47.5 6C51.8 7.5 54.8 17 54 23C53.8 23.8 53 24.3 51.6 23.5C48.8 21.8 46.4 22.4 44.4 23.4C42.4 24.4 40 23.5 40.2 21.5Z"
              fill="#FFFFFF"
            />
          </svg>
        </div>
      </div>
      {size === "lg" && <div className="orb-floor-shadow" />}
    </div>
  );
}
