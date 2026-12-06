function evalCondition(
  rule: { question_order: number; operator: string; value: any },
  allQuestions: any[],
  answers: Record<string, any>
): boolean {
  const depQ = allQuestions[rule.question_order];
  if (!depQ) return true;
  const actual = answers[depQ.id];
  if (actual === null || actual === undefined || actual === '') return false;

  const actualNum = Number(actual);
  const targetNum = Number(rule.value);

  switch (rule.operator) {
    case 'eq':
      return String(actual).toLowerCase() === String(rule.value).toLowerCase();
    case 'neq':
      return String(actual).toLowerCase() !== String(rule.value).toLowerCase();
    case 'gt':
      return !isNaN(actualNum) && !isNaN(targetNum) && actualNum > targetNum;
    case 'lt':
      return !isNaN(actualNum) && !isNaN(targetNum) && actualNum < targetNum;
    case 'gte':
      return !isNaN(actualNum) && !isNaN(targetNum) && actualNum >= targetNum;
    case 'lte':
      return !isNaN(actualNum) && !isNaN(targetNum) && actualNum <= targetNum;
    default:
      return true;
  }
}

export function checkShowIf(
  showIf: any,
  allQuestions: any[],
  answers: Record<string, any>
): boolean {
  if (!showIf) return true;
  if (Array.isArray(showIf.all)) {
    return showIf.all.every((r: any) => evalCondition(r, allQuestions, answers));
  }
  if (Array.isArray(showIf.any)) {
    return showIf.any.some((r: any) => evalCondition(r, allQuestions, answers));
  }
  return evalCondition(showIf, allQuestions, answers);
}

/** Replaces {{q1}}, {{q2}}, ... tokens with prior answers (1-based question index). */
export function resolvePiping(
  text: string,
  allQuestions: any[],
  answers: Record<string, any>
): string {
  if (!text || !text.includes('{{')) return text;
  return text.replace(/\{\{\s*q(\d+)\s*\}\}/gi, (_match, numStr) => {
    const idx = Number(numStr) - 1;
    const q = allQuestions[idx];
    if (!q) return '';
    const val = answers[q.id];
    if (val === null || val === undefined || val === '') return '—';
    return Array.isArray(val) ? val.join(', ') : String(val);
  });
}

export function checkSafetyThreshold(
  threshold: { operator?: string; value: number } | null | undefined,
  value: any
): boolean {
  if (!threshold || value === null || value === undefined || value === '') return false;
  const num = Number(value);
  const target = Number(threshold.value);
  if (isNaN(num) || isNaN(target)) return false;
  const op = threshold.operator || 'gte';
  if (op === 'gt') return num > target;
  if (op === 'lte') return num <= target;
  if (op === 'lt') return num < target;
  if (op === 'eq') return num === target;
  return num >= target;
}

/** True when a question has no usable answer (null, '', undefined or empty selection). */
export function isBlank(v: any): boolean {
  return Array.isArray(v) ? v.length === 0 : v === null || v === undefined || v === '';
}
