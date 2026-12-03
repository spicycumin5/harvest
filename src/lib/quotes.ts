import { useEffect, useState } from "react";

export const QUOTES = [
  "You are a product of what you do, not what you say you'll do.",
  "Small days, stacked, become a season.",
  "You don't have to feel ready. You only have to begin.",
  "A missed day is weather. Keep farming.",
  "Nothing grows faster for being worried over.",
  "Show up badly rather than not at all.",
  "Roots come first. Nobody claps for roots.",
  "Today's work is the only work you can do today.",
  "Promises are seeds. Doing is the water.",
  "The harvest remembers the ordinary days.",
  "Start again as often as you need to.",
  "Rest is part of the work, too.",
];

const FIRST_MS = 6_000;
const SHOW_MS = 16_000; // matches the .thought animation
const EVERY_MS = 4 * 60_000;

/** The quote on the farmer's mind right now, or null between quotes. Cycles from a random start, so none repeats early. */
export function useQuote(): string | null {
  const [quote, setQuote] = useState<string | null>(null);
  useEffect(() => {
    let i = Math.floor(Math.random() * QUOTES.length);
    let timer = window.setTimeout(show, FIRST_MS);
    function show() {
      setQuote(QUOTES[i++ % QUOTES.length]);
      timer = window.setTimeout(hide, SHOW_MS);
    }
    function hide() {
      setQuote(null);
      timer = window.setTimeout(show, EVERY_MS);
    }
    return () => clearTimeout(timer);
  }, []);
  return quote;
}
