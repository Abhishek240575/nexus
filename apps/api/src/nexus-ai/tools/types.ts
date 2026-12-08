export interface ToolSource {
  ref: number;
  type: 'post' | 'community' | 'debate' | 'topic';
  title: string;
  url: string; // in-app path, built by the server from real database rows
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
