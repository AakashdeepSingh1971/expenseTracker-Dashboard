export type WheelPart = { key: string; char: string; digit: number | null };

/**
 * Splits formatted money into parts keyed by distance from the decimal point, so each
 * digit keeps its own wheel when the amount grows or gains paise.
 */
export function wheelDigits(text: string): WheelPart[] {
  const chars = [...text];
  const dot = chars.lastIndexOf(".");
  const end = dot === -1 ? chars.length : dot;
  return chars.map((char, i) => {
    const digit = /\d/.test(char) ? Number(char) : null;
    return { key: `${end - i}${digit === null ? char : ""}`, char, digit };
  });
}
