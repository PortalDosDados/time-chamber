export type UserRole = "ADMIN" | "STUDENT";

export type QuestionType = "MULTIPLE_CHOICE" | "TRUE_FALSE";

export type ActivityMode = "PRACTICE" | "GRADED";

export type GradePolicy = "HIGHEST" | "LATEST";

export type FeedbackPolicy = "IMMEDIATE" | "AFTER_SUBMIT" | "AFTER_DEADLINE";

export type AttemptStatus = "IN_PROGRESS" | "SUBMITTED";

export type TrafficLight = "GREEN" | "YELLOW" | "RED";

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
}

export interface AuthSession {
  token: string;
  user: SessionUser;
}

export interface AdminDashboardCounts {
  axes: number;
  topics: number;
  students: number;
  questions: number;
  publishedActivities: number;
  submittedAttempts: number;
}

export interface AdminCriticalTopic {
  topicId: string;
  topicCode: string | null;
  topicName: string;
  axisId: string;
  axisName: string;
  totalAnswers: number;
  correctAnswers: number;
  accuracyPct: number;
}

export interface AdminDashboardResponse {
  counts: AdminDashboardCounts;
  criticalTopics: AdminCriticalTopic[];
}

export interface KnowledgeAxisSummary {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  passingGrade: number;
  published: boolean;
  createdAt?: string;
  topicCount?: number;
  questionCount?: number;
  activityCount?: number;
  enrolledCount?: number;
}

export interface TopicDto {
  id: string;
  axisId: string;
  parentTopicId: string | null;
  code: string | null;
  name: string;
  orderIndex: number;
}

export interface AxisEnrolledStudentItem {
  id: string;
  username: string;
  displayName: string;
  active: boolean;
  enrolledAt: string;
}

export interface AdminAxisDetailResponse {
  axis: KnowledgeAxisSummary;
  topics: TopicDto[];
  students: AxisEnrolledStudentItem[];
}

export interface StudentAxisRef {
  id: string;
  code: string | null;
  name: string;
}

export interface StudentGamificationSummary {
  totalXp: number;
  level: number;
  currentStreak: number;
  bestStreak: number;
  studiedToday: boolean;
  lastStudyAt: string | null;
  completedAttempts: number;
  completedReviews: number;
  totalCorrectAnswers: number;
}

export interface StudentTopicProgressItem {
  topicId: string;
  parentTopicId: string | null;
  code: string | null;
  name: string;
  orderIndex: number;
  officialTotal: number;
  officialCorrect: number;
  officialAccuracyPct: number | null;
  reviewTotal: number;
  reviewCorrect: number;
}

export interface AxisRankingEntry {
  rank: number;
  studentId: string;
  displayName: string;
  isCurrentUser: boolean;
  xp: number;
  level: number;
  currentStreak: number;
}

export interface StudentAxisRankingResponse {
  showInRanking: boolean;
  weekly: AxisRankingEntry[];
  allTime: AxisRankingEntry[];
}

export interface StudentReviewQuestion {
  id: string;
  type: QuestionType;
  promptMarkdown: string;
  imageUrl: string | null;
  topicNames: string[];
  options: StudentAttemptQuestionOption[];
}

export interface StudentStartReviewResponse {
  session: {
    id: string;
    axisId: string;
    status: "IN_PROGRESS" | "COMPLETED";
    questionCount: number;
    startedAt: string;
  };
  questions: StudentReviewQuestion[];
}

export interface StudentAnswerReviewResponse {
  ok: boolean;
  questionId: string;
  selectedOptionId: string;
  isCorrect: boolean;
  correctOptionId: string | null;
  explanationMarkdown: string | null;
  answeredCount: number;
  questionCount: number;
  sessionCompleted: boolean;
  correctCount: number;
  xpEarned: number;
}

export interface StudentCompleteReviewResponse {
  sessionId: string;
  status: "IN_PROGRESS" | "COMPLETED";
  answeredCount: number;
  questionCount: number;
  correctCount: number;
  xpEarned: number;
}

export interface AdminStudentSummary {
  id: string;
  username: string;
  displayName: string;
  active: boolean;
  createdAt: string;
  axes: StudentAxisRef[];
  engagement?: StudentGamificationSummary;
}

export interface StudentPinResetResult {
  id: string;
  username: string;
  displayName: string;
  tempPin: string;
}

export interface AdminStudentUpdateResult {
  id: string;
  username: string;
  displayName: string;
  active: boolean;
}

export interface AdminBatchStudentError {
  index: number;
  displayName: string;
  username: string;
  message: string;
}

export interface AdminCreateStudentsBatchResponse {
  created: StudentPinResetResult[];
  errors: AdminBatchStudentError[];
}

export interface AdminQuestionOptionDto {
  id: string;
  text: string;
  isCorrect: boolean;
  orderIndex: number;
}

export interface AdminQuestionDto {
  id: string;
  axisId: string;
  type: QuestionType;
  promptMarkdown: string;
  imageUrl: string | null;
  explanationMarkdown: string | null;
  createdAt: string;
  topicIds: string[];
  options: AdminQuestionOptionDto[];
}

export interface AdminActivityDto {
  id: string;
  axisId: string;
  title: string;
  description: string | null;
  mode: ActivityMode;
  maxAttempts: number | null;
  startsAt: string | null;
  endsAt: string | null;
  gradePolicy: GradePolicy;
  feedbackPolicy: FeedbackPolicy;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  published: boolean;
  createdAt: string;
  questionIds: string[];
  attemptCount: number;
}

export interface AdminReportAnswerFact {
  studentId: string;
  questionId: string;
  axisId: string;
  isCorrect: boolean;
  topicIds: string[];
}

export interface AdminReportStudentRow {
  studentId: string;
  username: string;
  displayName: string;
  grades: Record<string, number | null>;
  average: number | null;
  isPassing: boolean | null;
  axisXp?: number;
  currentStreak?: number;
  completedReviews?: number;
  lastStudyAt?: string | null;
}

export interface AdminReportsResponse {
  axis: {
    id: string;
    code: string | null;
    name: string;
    passingGrade: number;
  };
  gradedActivities: Array<{
    id: string;
    title: string;
    gradePolicy: GradePolicy;
  }>;
  students: AdminReportStudentRow[];
  topics: TopicDto[];
  answers: AdminReportAnswerFact[];
}

export interface StudentDashboardAxis {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  passingGrade: number;
  enrolledAt: string;
  average: number | null;
  isPassing: boolean | null;
  totalGradedActivities: number;
  completedGradedActivities: number;
  pendingCount: number;
  answeredQuestionsCount?: number;
  topicMasteryPct?: number | null;
}

export interface StudentAvailableAxis {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  passingGrade: number;
  topicCount: number;
  activityCount: number;
  enrolledCount: number;
}

export interface StudentPendingActivity {
  id: string;
  axisId: string;
  axisName: string;
  title: string;
  mode: ActivityMode;
  endsAt: string | null;
  maxAttempts: number | null;
}

export interface StudentDashboardResponse {
  enrolledAxes: StudentDashboardAxis[];
  availableAxes: StudentAvailableAxis[];
  pendingActivities: StudentPendingActivity[];
  gamification?: StudentGamificationSummary;
}

export interface StudentAttemptSummary {
  id: string;
  attemptNumber: number;
  status: AttemptStatus;
  score: number | null;
  startedAt: string;
  submittedAt: string | null;
  canViewReview: boolean;
}

export interface StudentAxisActivityItem {
  id: string;
  title: string;
  description: string | null;
  mode: ActivityMode;
  maxAttempts: number | null;
  startsAt: string | null;
  endsAt: string | null;
  gradePolicy: GradePolicy;
  feedbackPolicy: FeedbackPolicy;
  questionCount: number;
  resolvedGrade: number | null;
  inProgressAttemptId: string | null;
  attempts: StudentAttemptSummary[];
}

export interface StudentAxisDetailResponse {
  axis: {
    id: string;
    code: string | null;
    name: string;
    description: string | null;
    passingGrade: number;
    average: number | null;
    isPassing: boolean | null;
  };
  showInRanking?: boolean;
  topicProgress?: StudentTopicProgressItem[];
  weakQuestionsCount?: number;
  activities: StudentAxisActivityItem[];
}

export interface StudentAttemptQuestionOption {
  id: string;
  text: string;
}

export interface StudentAttemptQuestion {
  id: string;
  type: QuestionType;
  promptMarkdown: string;
  imageUrl: string | null;
  options: StudentAttemptQuestionOption[];
}

export interface StudentStartAttemptResponse {
  attempt: {
    id: string;
    activityId: string;
    attemptNumber: number;
    status: AttemptStatus;
    startedAt: string;
  };
  activity: {
    id: string;
    axisId: string;
    title: string;
    description: string | null;
    mode: ActivityMode;
    feedbackPolicy: FeedbackPolicy;
    endsAt: string | null;
  };
  questions: StudentAttemptQuestion[];
  answers: Record<string, string>;
  immediateFeedback?: Record<string, ImmediateQuestionFeedback>;
}

export interface ImmediateQuestionFeedback {
  isCorrect: boolean;
  correctOptionId: string | null;
  explanationMarkdown: string | null;
}

export interface StudentSaveAnswerResponse {
  ok: boolean;
  questionId: string;
  selectedOptionId: string;
  feedback: ImmediateQuestionFeedback | null;
}

export interface StudentAttemptReviewItem {
  questionId: string;
  promptMarkdown: string;
  imageUrl: string | null;
  explanationMarkdown: string | null;
  selectedOptionId: string | null;
  isCorrect: boolean;
  correctOptionId: string | null;
  options: Array<{
    id: string;
    text: string;
    isCorrect: boolean;
  }>;
}

export interface StudentAttemptResultResponse {
  attempt: {
    id: string;
    activityId: string;
    attemptNumber: number;
    status: AttemptStatus;
    score: number;
    submittedAt: string | null;
  };
  axisId?: string;
  activityTitle?: string;
  passingGrade?: number;
  correctCount: number;
  totalCount: number;
  feedbackVisible: boolean;
  feedbackPolicy: FeedbackPolicy;
  endsAt: string | null;
  review: StudentAttemptReviewItem[] | null;
}

export interface StudentDiagnosticsResponse {
  axes: Array<{
    id: string;
    code: string | null;
    name: string;
    passingGrade: number;
  }>;
  topics: TopicDto[];
  answers: Array<{
    questionId: string;
    axisId: string;
    isCorrect: boolean;
    topicIds: string[];
  }>;
}
