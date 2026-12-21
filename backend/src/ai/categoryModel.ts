import { Tag, type TagType } from './triage';

type Example = { subject: string; body: string; tag: TagType };
const stop = new Set(
  'the our this that for are was has and but can have would could please you how with from who their what when they does some them which into after before since because than there will want'.split(
    ' '
  )
);
function words(text: string) {
  return (text.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter((w) => !stop.has(w));
}

// Multinomial naive Bayes. Fit counts and vocabulary exclusively on this training split.
export function train(examples: Example[]) {
  const tags = Object.values(Tag);
  const vocabulary = new Set<string>();
  const counts = tags.map((tag) => {
    const rows = examples.filter((e) => e.tag === tag);
    const frequency = new Map<string, number>();
    let total = 0;
    for (const row of rows)
      for (const word of words(row.subject + ' ' + row.body)) {
        vocabulary.add(word);
        frequency.set(word, (frequency.get(word) || 0) + 1);
        total++;
      }
    return { tag, documents: rows.length, total, frequency };
  });
  return (text: string) => {
    const known = words(text).filter((word) => vocabulary.has(word));
    if (!known.length) return { tag: null, evidence: [] };
    const scores = counts
      .map((c) => {
        const weight = (word: string) =>
          Math.log(((c.frequency.get(word) || 0) + 1) / (c.total + vocabulary.size));
        const prior = Math.log((c.documents + 1) / (examples.length + tags.length));
        const score = known.reduce((sum, w) => sum + weight(w), prior);
        return { tag: c.tag, score, weight };
      })
      .sort((a, b) => b.score - a.score);
    const [best, next] = scores;
    const lift = (w: string) => best.weight(w) - next.weight(w);
    const evidence = [...new Set(known)]
      .filter((w) => lift(w) > 0)
      .sort((a, b) => lift(b) - lift(a))
      .slice(0, 4);
    return { tag: best.tag, evidence };
  };
}
