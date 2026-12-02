// Where the cover pictures come from, and how to find out which server is answering today.
//
// The dataset gives every cover as an address on Goodreads' image server. Goodreads belongs to
// Amazon, and the very same picture is published under the same path on several servers. Which of
// them answers has changed over the years, so instead of trusting one, the seed (and
// `npm run db:covers`) asks each server for a few dozen covers and uses the one that sends them.
//
// The list is repeated in src/lib/covers.ts, which makes the browser try the others when a single
// picture fails. Keep the two in step.

export const COVER_HOSTS = ["https://i.gr-assets.com", "https://m.media-amazon.com", "https://images-na.ssl-images-amazon.com"];

// The part of a cover address that is the same on every server.
const COVER_PATH = /\/images\/S\/compressed\.photo\.goodreads\.com\/books\/[^?#]+$/;

export function coverPath(url) {
  return url?.match(COVER_PATH)?.[0] ?? null;
}

export function withHost(url, host) {
  const path = coverPath(url);
  return path ? host + path : url;
}

// Is there really a picture at this address? Asks for it the way a browser would (no Referer),
// and only believes an answer that says "image" and is bigger than a placeholder dot.
export async function pictureAnswers(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: "image/*" }, redirect: "follow" });
    if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("image/")) {
      await response.body?.cancel();
      return false;
    }
    const bytes = (await response.arrayBuffer()).byteLength;
    return bytes > 1000;
  } catch {
    return false; // no answer in ten seconds, no such server, no internet
  }
}

// Runs `task` over `items`, a few at a time.
async function inBatches(items, size, task) {
  const results = [];
  for (let start = 0; start < items.length; start += size) {
    results.push(...(await Promise.all(items.slice(start, start + size).map(task))));
  }
  return results;
}

// Tries a sample of covers on every server. Returns the scores and the server to use: the one
// that sent the most pictures (the first in the list wins a tie). `best` is null when no server
// sent anything, which usually means there is no internet connection right now.
export async function pickCoverHost(sampleUrls) {
  const paths = sampleUrls.map(coverPath).filter(Boolean);
  const scores = [];
  for (const host of COVER_HOSTS) {
    const answers = await inBatches(paths, 8, (path) => pictureAnswers(host + path));
    scores.push({ host, ok: answers.filter(Boolean).length, tried: paths.length });
  }
  const best = scores.reduce((winner, score) => (score.ok > winner.ok ? score : winner), scores[0]);
  return { scores, best: best.ok > 0 ? best.host : null };
}

export function describeScores(scores) {
  return scores.map((score) => `${new URL(score.host).hostname} sent ${score.ok} of ${score.tried}`).join(", ");
}
