import { compareTools } from "../catalog.js";
import type { EnvironmentId } from "./environment.js";

export type EnvFilter = "ALL" | EnvironmentId;
/** `asc` is A–Z by the label on the row. `desc` is that order reversed. */
export type ToolOrder = "asc" | "desc";

export interface FloorServerInput {
  id: string;
  name: string;
  originLabel: string;
  skipReason?: string;
  notice?: string;
  credentials: boolean;
  environment?: EnvironmentId;
  /** Undefined while this server's tools are still being read. */
  tools?: FloorToolInput[];
  /** Undefined while this server is still being read. Empty when it declares no skills. */
  skills?: FloorSkillInput[];
  /** Why the skill list is missing or incomplete. */
  skillsNote?: string;
  error?: string;
}

export interface FloorSkillInput {
  uri: string;
  name: string;
  description: string;
  fileCount?: number;
  dynamic: boolean;
}

export interface FloorToolInput {
  name: string;
  title?: string;
  description?: string;
  iconPath?: string;
  iconSvg?: string;
  favourite: boolean;
  /** The tool has been run from Try on this machine. */
  used?: boolean;
}

export interface FloorShelfServer {
  id: string;
  name: string;
  originLabel: string;
  environment?: EnvironmentId;
  credentials: boolean;
  selected: boolean;
  /** Set while a search is active and this server's tools are loaded. */
  matchCount?: number;
  status?: string;
  notice?: string;
}

export interface FloorToolView {
  serverId: string;
  serverName: string;
  originLabel: string;
  environment?: EnvironmentId;
  name: string;
  title: string;
  description?: string;
  iconPath?: string;
  iconSvg?: string;
  favourite: boolean;
  used: boolean;
  showServer: boolean;
}

export interface FloorSkillView {
  serverId: string;
  serverName: string;
  originLabel: string;
  environment?: EnvironmentId;
  uri: string;
  name: string;
  description: string;
  fileCount?: number;
  dynamic: boolean;
  showServer: boolean;
}

export interface FloorView {
  selectedId?: string;
  servers: FloorShelfServer[];
  favourites: FloorToolView[];
  tools: FloorToolView[];
  skills: FloorSkillView[];
  /** Why skills are missing or incomplete for the selected server. */
  skillsNote?: string;
  message?: string;
  pendingNote?: string;
}

export function visibleServers<T extends { environment?: EnvironmentId }>(servers: readonly T[], filter: EnvFilter): T[] {
  if (filter === "ALL") {
    return [...servers];
  }
  return servers.filter((server) => server.environment === filter);
}

/** A query matches the tool, its server, or where that server was configured. */
export function toolMatchesQuery(
  query: string,
  tool: { name: string; title?: string; description?: string },
  serverName: string,
  originLabel: string,
): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (needle.length === 0) {
    return true;
  }
  const haystack = [tool.title ?? "", tool.name, tool.description ?? "", serverName, originLabel]
    .join("\n")
    .toLocaleLowerCase();
  return haystack.includes(needle);
}

/**
 * With an empty query, only the selected server is listed.
 * A query loads every visible server, selected server first.
 * Skipped servers are never started.
 */
export function serverIdsToLoad(
  servers: readonly { id: string; environment?: EnvironmentId; skipReason?: string }[],
  selectedId: string | undefined,
  query: string,
  filter: EnvFilter,
): string[] {
  const visible = visibleServers(servers, filter).filter((server) => !server.skipReason);
  if (query.trim().length === 0) {
    const selected = visible.find((server) => server.id === selectedId) ?? visible[0];
    return selected ? [selected.id] : [];
  }
  const first = visible.filter((server) => server.id === selectedId);
  const rest = visible.filter((server) => server.id !== selectedId);
  return [...first, ...rest].map((server) => server.id);
}

/** Favourites stay above the other tools. Both groups use the tool list order. */
export function buildFloorView(input: {
  servers: readonly FloorServerInput[];
  selectedId?: string;
  query: string;
  envFilter: EnvFilter;
  usedOnly?: boolean;
  toolOrder?: ToolOrder;
}): FloorView {
  const usedOnly = input.usedOnly === true;
  const toolOrder = input.toolOrder === "desc" ? "desc" : "asc";
  const visible = visibleServers(input.servers, input.envFilter);
  const selectedId = visible.some((server) => server.id === input.selectedId)
    ? input.selectedId
    : visible[0]?.id;
  const searching = input.query.trim().length > 0;
  const servers = visible.map((server) => toShelf(server, selectedId, input.query, searching, usedOnly));

  if (!searching) {
    return { selectedId, servers, ...toolsForSelected(visible, selectedId, input.envFilter, usedOnly, toolOrder) };
  }
  return { selectedId, servers, ...toolsForSearch(visible, input.query, usedOnly, toolOrder) };
}

/** Favourites stay first. Each group follows the chosen order. */
export function sortListedTools<T extends { name: string; title?: string; favourite: boolean }>(
  rows: readonly T[],
  order: ToolOrder,
): T[] {
  const direction = order === "desc" ? -1 : 1;
  const byLabel = (left: T, right: T) => direction * compareTools(left, right);
  const favourites = rows.filter((row) => row.favourite).sort(byLabel);
  const others = rows.filter((row) => !row.favourite).sort(byLabel);
  return [...favourites, ...others];
}

function toShelf(
  server: FloorServerInput,
  selectedId: string | undefined,
  query: string,
  searching: boolean,
  usedOnly: boolean,
): FloorShelfServer {
  let matchCount: number | undefined;
  if (searching && !server.skipReason && server.tools) {
    const toolCount = server.tools.filter((tool) => toolMatchesQuery(query, tool, server.name, server.originLabel) && (!usedOnly || tool.used === true)).length;
    const skillCount = usedOnly ? 0 : (server.skills ?? []).filter((skill) => skillMatchesQuery(query, skill, server.name, server.originLabel)).length;
    matchCount = toolCount + skillCount;
  }
  return {
    id: server.id,
    name: server.name,
    originLabel: server.originLabel,
    environment: server.environment,
    credentials: server.credentials,
    selected: server.id === selectedId,
    matchCount,
    status: server.skipReason ?? server.error,
    notice: server.notice,
  };
}

function toolsForSelected(
  visible: readonly FloorServerInput[],
  selectedId: string | undefined,
  filter: EnvFilter,
  usedOnly: boolean,
  toolOrder: ToolOrder,
): Pick<FloorView, "favourites" | "tools" | "skills" | "skillsNote" | "message" | "pendingNote"> {
  const current = visible.find((server) => server.id === selectedId);
  if (!current) {
    const message = filter === "ALL" ? "No MCP servers found." : "No servers in this environment.";
    return { favourites: [], tools: [], skills: [], message };
  }
  if (current.skipReason) {
    return { favourites: [], tools: [], skills: [], message: current.skipReason };
  }
  if (current.error) {
    return { favourites: [], tools: [], skills: [], message: current.error };
  }
  if (!current.tools) {
    return { favourites: [], tools: [], skills: [], message: "Loading…", pendingNote: undefined };
  }
  const rows = current.tools.map((tool) => toRow(current, tool, false));
  const shown = usedOnly ? rows.filter((row) => row.used) : rows;
  const skills = usedOnly ? [] : sortSkills(current, false, toolOrder);
  if (shown.length === 0 && skills.length === 0) {
    const message = current.tools.length === 0 ? "This server reported no tools." : "No used tools.";
    return { favourites: [], tools: [], skills: [], message, skillsNote: current.skillsNote };
  }
  const split = splitFavourites(shown, toolOrder);
  return { favourites: split.favourites, tools: split.others, skills, skillsNote: current.skillsNote };
}

function toolsForSearch(
  visible: readonly FloorServerInput[],
  query: string,
  usedOnly: boolean,
  toolOrder: ToolOrder,
): Pick<FloorView, "favourites" | "tools" | "skills" | "message" | "pendingNote"> {
  const rows: FloorToolView[] = [];
  const skills: FloorSkillView[] = [];
  let pending = false;
  for (const server of visible) {
    if (server.skipReason) {
      continue;
    }
    if (!server.tools) {
      pending = true;
      continue;
    }
    if (server.error) {
      continue;
    }
    for (const tool of server.tools) {
      if (toolMatchesQuery(query, tool, server.name, server.originLabel)) {
        rows.push(toRow(server, tool, true));
      }
    }
    if (!usedOnly) {
      for (const skill of server.skills ?? []) {
        if (skillMatchesQuery(query, skill, server.name, server.originLabel)) {
          skills.push(toSkillRow(server, skill, true));
        }
      }
    }
  }
  const shown = usedOnly ? rows.filter((row) => row.used) : rows;
  const split = splitFavourites(shown, toolOrder);
  const orderedSkills = sortSkillRows(skills, toolOrder);
  const pendingNote = pending ? "Still checking the other servers." : undefined;
  const failed = visible.find((server) => server.error)?.error;
  let message: string | undefined;
  if (shown.length === 0 && orderedSkills.length === 0 && !pending) {
    message = rows.length > 0 && usedOnly ? "No used tools." : (failed ?? "No tools match.");
  }
  return { favourites: split.favourites, tools: split.others, skills: orderedSkills, message, pendingNote };
}

function toRow(server: FloorServerInput, tool: FloorToolInput, showServer: boolean): FloorToolView {
  return {
    serverId: server.id,
    serverName: server.name,
    originLabel: server.originLabel,
    environment: server.environment,
    name: tool.name,
    title: tool.title && tool.title.length > 0 ? tool.title : tool.name,
    description: tool.description,
    iconPath: tool.iconPath,
    iconSvg: tool.iconSvg,
    favourite: tool.favourite,
    used: tool.used === true,
    showServer,
  };
}

function skillMatchesQuery(
  query: string,
  skill: FloorSkillInput,
  serverName: string,
  originLabel: string,
): boolean {
  return toolMatchesQuery(
    query,
    { name: skill.name, description: `${skill.description}\n${skill.uri}` },
    serverName,
    originLabel,
  );
}

function sortSkills(server: FloorServerInput, showServer: boolean, order: ToolOrder): FloorSkillView[] {
  return sortSkillRows((server.skills ?? []).map((skill) => toSkillRow(server, skill, showServer)), order);
}

function sortSkillRows(rows: FloorSkillView[], order: ToolOrder): FloorSkillView[] {
  const direction = order === "desc" ? -1 : 1;
  return [...rows].sort((left, right) => direction * compareTools(left, right));
}

function toSkillRow(server: FloorServerInput, skill: FloorSkillInput, showServer: boolean): FloorSkillView {
  return {
    serverId: server.id,
    serverName: server.name,
    originLabel: server.originLabel,
    environment: server.environment,
    uri: skill.uri,
    name: skill.name,
    description: skill.description,
    fileCount: skill.fileCount,
    dynamic: skill.dynamic,
    showServer,
  };
}

function splitFavourites(rows: FloorToolView[], order: ToolOrder): { favourites: FloorToolView[]; others: FloorToolView[] } {
  const sorted = sortListedTools(rows, order);
  return {
    favourites: sorted.filter((row) => row.favourite),
    others: sorted.filter((row) => !row.favourite),
  };
}
