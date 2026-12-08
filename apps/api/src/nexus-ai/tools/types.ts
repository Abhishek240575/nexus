export interface ToolSource {
  ref: number;
  type: 'post' | 'community' | 'debate' | 'topic' | 'web';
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
  run: (args: Record<string, unknown>, nextRef: () => number) => Promise<ToolRun>;
}
