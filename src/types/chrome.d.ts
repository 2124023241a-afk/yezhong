interface ChromeTab {
  id?: number;
  title?: string;
  url?: string;
}

interface ChromeScriptingResult {
  result?: unknown;
}

interface Chrome {
  runtime: { id?: string };
  tabs: {
    query(queryInfo: { active: boolean; currentWindow: boolean }): Promise<ChromeTab[]>;
  };
  scripting: {
    executeScript(options: { target: { tabId: number }; func: () => unknown }): Promise<ChromeScriptingResult[]>;
  };
}

declare const chrome: Chrome | undefined;
