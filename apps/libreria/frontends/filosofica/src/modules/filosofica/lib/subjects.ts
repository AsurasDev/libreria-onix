/**
 * Thema codes (1QBAG, QDHA…) say nothing to a reader: the product page's
 * «Temas» lists only the subjects that already come as words.
 */
export const readableSubjects = (subjects: readonly string[] = []): string[] =>
  subjects.filter((subject) => subject.trim() !== "" && !/^[0-9A-Z*.\-]+$/.test(subject.trim()))
