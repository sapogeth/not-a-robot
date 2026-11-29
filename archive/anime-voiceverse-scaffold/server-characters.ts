import "server-only";

const AGENT_ENV_BY_CHARACTER: Record<string, string> = {
  kakashi: "SPEKO_AGENT_KAKASHI_ID",
  naruto: "SPEKO_AGENT_NARUTO_ID",
  sasuke: "SPEKO_AGENT_SASUKE_ID",
};

export function getSpekoAgentId(characterId: string): string | null {
  const envName = AGENT_ENV_BY_CHARACTER[characterId];
  if (!envName) return null;
  return process.env[envName]?.trim() || null;
}
