import { wheelDigits } from "@/lib/odometer";

const DIGITS = Array.from({ length: 10 }, (_, d) => d);

/** An amount whose digits roll to their new value, like an odometer. Screen readers get plain text. */
export function RollingAmount({ text }: { text: string }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="inline-flex max-w-full align-bottom leading-[1.2]">
        {wheelDigits(text).map(({ key, char, digit }) =>
          digit === null ? (
            <span key={key}>{char}</span>
          ) : (
            <span key={key} className="h-[1.2em] overflow-hidden tabular-nums">
              <span
                className="block transition-transform duration-500 [transition-timing-function:var(--ease-in-out)]"
                style={{ transform: `translateY(${digit * -10}%)` }}
              >
                {DIGITS.map((d) => (
                  <span key={d} className="block h-[1.2em]">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          ),
        )}
      </span>
    </>
  );
}
