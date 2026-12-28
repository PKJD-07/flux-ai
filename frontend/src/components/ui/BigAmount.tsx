interface BigAmountProps {
  children: string; // the amount, already formatted
  size: string; // the font size when there is room, as CSS
  className?: string;
}

// A large figure on one line. It has its own line height, so what follows never rides up into it,
// and it shrinks to fit its box, so a long amount never wraps or gets cut off.
export function BigAmount({ children, size, className = '' }: BigAmountProps) {
  // A character is at most about two thirds as wide as the font size
  const fit = `${(150 / children.length).toFixed(2)}cqi`;

  return (
    <span className="block w-full [container-type:inline-size]">
      <span
        className={`block whitespace-nowrap tabular-nums leading-tight tracking-[0.01em] ${className}`}
        style={{ fontSize: `min(${size}, ${fit})` }}
      >
        {children}
      </span>
    </span>
  );
}
