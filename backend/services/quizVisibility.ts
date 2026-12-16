export function studentAttempt<T extends { answers?: unknown; show_results_immediately?: boolean }>(attempt: T): T {
  const { show_results_immediately, ...result } = attempt;
  const answers = Array.isArray(attempt.answers) ? attempt.answers : [];
  return {
    ...result,
    answers: answers.filter(answer => answer && typeof answer === 'object').map(answer => ({
      questionId: answer.questionId,
      userAnswer: answer.userAnswer,
      ...(show_results_immediately !== false && { isCorrect: answer.isCorrect, marksAwarded: answer.marksAwarded })
    }))
  } as T;
}
