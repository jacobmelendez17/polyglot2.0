/** One answer as the browser sends it: the cell, the try it is making, and what was typed. */
export type SubmittedAnswerInput = {
  subjectCode: string;
  tryNumber: number;
  answer: string;
};
