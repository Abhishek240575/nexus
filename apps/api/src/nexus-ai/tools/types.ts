export interface ToolSource {
  ref: number;
  type: 'post' | 'community' | 'debate' | 'topic' | 'user' | 'web';
  title: string;
  url: string; // in-app path built from real database rows; for type 'web', the page URL reported by the search API
}

export interface ToolRun {
  results: unknown[];
  sources: ToolSource[];
}

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  status: string; // shown to the user while the tool runs
  run: (args: Record<string, unknown>, nextRef: () => number, ctx: ToolContext) => Promise<ToolRun>;
}

/** Who is asking. Tools that return personal data must only ever use ctx.userId, never an argument. */
export interface ToolContext {
  userId: string;
}
