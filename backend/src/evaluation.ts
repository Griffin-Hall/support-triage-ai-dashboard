import { train } from './ai/categoryModel';
import { classifyCategory, classifyPriority, Priority } from './ai/triage';
import { DEMO_TICKET_TEMPLATES } from './seedDemoTickets';

// Synthetic fixtures are labeled separately from the local classifier.
// No customer messages or remote inference calls are involved.
const fullModel = train(DEMO_TICKET_TEMPLATES);
export function compareMessage(text: string) {
  const match = DEMO_TICKET_TEMPLATES.find((r) => r.subject + ' ' + r.body === text);
  const predict = match ? train(DEMO_TICKET_TEMPLATES.filter((e) => e !== match)) : fullModel;
  return { rules: classifyCategory(text).tag, ...predict(text) };
}
export function evaluateRules() {
  const cases = DEMO_TICKET_TEMPLATES.map(({ subject, body, tag, priority }) => {
    const text = subject + ' ' + body;
    const result = classifyCategory(text);
    const model = compareMessage(text).tag;
    return {
      subject,
      model,
      expected: tag,
      predicted: result.tag,
      priority,
      predictedPriority: classifyPriority(text, result.tag),
      review: result.needsReview,
    };
  });
  const critical = cases.filter((row) => row.priority === Priority.URGENT);
  return {
    modelMatches: cases.filter((c) => c.model === c.expected).length,
    modelErrors: cases.filter((c) => c.model !== c.expected),
    total: cases.length,
    matches: cases.filter((row) => row.expected === row.predicted).length,
    reviews: cases.filter((row) => row.review).length,
    urgent: critical.length,
    detected: critical.filter((row) => row.predictedPriority === Priority.URGENT).length,
    errors: cases.filter((row) => row.expected !== row.predicted || row.priority !== row.predictedPriority),
  };
}
