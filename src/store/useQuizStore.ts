import { create } from 'zustand';
import type { QuizAnswerResult } from '@/types';

interface QuizState {
  currentIndex: number;
  results: QuizAnswerResult[];
  isFinished: boolean;
  guessedYear: number;
  drawTool: 'pen' | 'freehand';

  startQuiz: (initialYear?: number) => void;
  recordResult: (result: QuizAnswerResult) => void;
  nextQuestion: (totalQuestions: number) => void;
  setGuessedYear: (year: number) => void;
  setDrawTool: (tool: 'pen' | 'freehand') => void;
  resetQuiz: () => void;
}

export const useQuizStore = create<QuizState>((set) => ({
  currentIndex: 0,
  results: [],
  isFinished: false,
  guessedYear: 450,
  drawTool: 'pen',

  startQuiz: (initialYear = 450) =>
    set({
      currentIndex: 0,
      results: [],
      isFinished: false,
      guessedYear: initialYear,
      drawTool: 'pen',
    }),

  recordResult: (result) =>
    set((state) => ({
      results: [
        ...state.results.filter((r) => r.quizItemId !== result.quizItemId),
        result,
      ],
    })),

  nextQuestion: (totalQuestions) =>
    set((state) => {
      const next = state.currentIndex + 1;
      if (next >= totalQuestions) {
        return { isFinished: true };
      }
      return { currentIndex: next };
    }),

  setGuessedYear: (guessedYear) => set({ guessedYear }),

  setDrawTool: (drawTool) => set({ drawTool }),

  resetQuiz: () =>
    set({
      currentIndex: 0,
      results: [],
      isFinished: false,
      drawTool: 'pen',
    }),
}));
