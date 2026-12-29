export type FeedbackStatus = "new" | "processing" | "resolved" | "closed" | "spam";
export type FeedbackCategory =
  | "incorrect_info"
  | "missing_info"
  | "broken_page"
  | "suggestion"
  | "other";
export type FeedbackSource = "website" | "open";
export type FeedbackTargetType = "event" | "organization" | "profile";

export type Feedback = {
  id: string;
  source: FeedbackSource;
  category: FeedbackCategory;
  contentSummary: string;
  status: FeedbackStatus;
  page: { path: string | null; title: string | null };
  target: { type: FeedbackTargetType; id: string } | null;
  application: { id: string; name: string } | null;
  createdAt: string;
};

export type FeedbackDetail = Omit<Feedback, "contentSummary"> & {
  content: string;
  contactEmail: string | null;
  internalNote: string | null;
  lastHandledByUserId: string | null;
  updatedAt: string;
  closedAt: string | null;
};
