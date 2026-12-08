import { zhCN } from "./zh-CN";

export { zhCN };

export function formatMsg(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined ? String(vars[k]) : `{${k}}`
  );
}

export function useI18n() {
  return {
    locale: "zh-CN" as const,
    t: zhCN,
    fmt: formatMsg,
  };
}
