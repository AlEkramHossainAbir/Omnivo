import { useMemo } from 'react';
import { encode } from 'uqr';

// The setup's QR code (decision 3): the otpauth:// address the authenticator app reads. uqr only
// works out the dark and light squares; we draw them as one SVG path, so no HTML from a library is
// put into the page. ecc 'M' (15%) reads well off a laptop screen with a glare; the address is short
// (about 120 characters), so the code stays small. border 4 is the quiet zone the QR standard asks
// for: without it some phone cameras do not find the code's corners
export function QrCode({
  value,
  label,
  size = 192,
}: {
  value: string;
  label: string;
  size?: number;
}) {
  const { path, width } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 4 });
    // One "M x y h1 v1 h-1 z" per dark square. A path, not a <rect> each: about 600 elements less
    let d = '';
    qr.data.forEach((row, y) => {
      row.forEach((dark, x) => {
        if (dark) d += `M${String(x)} ${String(y)}h1v1h-1z`;
      });
    });
    return { path: d, width: qr.size };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${String(width)} ${String(width)}`}
      width={size}
      height={size}
      // crispEdges: no blurred seams between squares when the size is not a whole multiple
      shapeRendering="crispEdges"
      className="rounded-lg border border-line"
    >
      {/* The one place with raw colors (CLAUDE.md asks for tokens): a QR code must be dark on light
          in both themes, because cameras read it that way, and the tokens turn light in the dark
          theme. Black on white, like the parcel label and the receipt */}
      <rect width={width} height={width} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
