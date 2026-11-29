const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  sec: 1,
  m: 60,
  min: 60,
  h: 3600,
  hr: 3600,
  d: 86400,
  day: 86400,
};

function parseBoundaryToken(token: string): number | null {
  const match = token.trim().match(/^([\d.]+)\s*(s|sec|m|min|h|hr|d|day)?$/i);

  if (!match) return null;

  const value = parseFloat(match[1]);

  if (!Number.isFinite(value) || value <= 0) return null;

  const unit = (match[2] ?? "m").toLowerCase();

  return Math.round(value * UNIT_SECONDS[unit]);
}

export function parseBoundariesInput(input: string): number[] | null {
  const tokens = input
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) return null;

  const values = tokens.map(parseBoundaryToken);

  if (values.some((v) => v == null)) return null;

  return values as number[];
}

export function formatBoundariesInput(secondsList: number[]): string {
  return secondsList
    .map((seconds) => {
      if (seconds % 86400 === 0) return `${seconds / 86400}d`;
      if (seconds % 3600 === 0) return `${seconds / 3600}h`;
      if (seconds % 60 === 0) return `${seconds / 60}m`;

      return `${seconds}s`;
    })
    .join(", ");
}
