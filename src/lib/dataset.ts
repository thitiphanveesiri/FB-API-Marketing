import type { Ad, Agency, QuickReply, Campaign, DailyPerf, Evaluation, FbPage, ImportRecord, Lead, Message, PageInsight, PagePost, PostComment, User } from "./types";

export interface Dataset {
  users: User[];
  pages: FbPage[];
  agencies: Agency[];
  quickReplies: QuickReply[];
  campaigns: Campaign[];
  ads: Ad[];
  perf: DailyPerf[];
  leads: Lead[];
  messages: Record<string, Message[]>;
  evaluations: Evaluation[];
  imports: ImportRecord[];
  insights: PageInsight[];
  comments: PostComment[];
  posts: PagePost[];
}
export const emptyDataset = (): Dataset => ({ users: [], pages: [], agencies: [], quickReplies: [], campaigns: [], ads: [], perf: [], leads: [], messages: {}, evaluations: [], imports: [], insights: [], comments: [], posts: [] });
