import type { CrewGraph, FlowNode } from "./types";

// Built-in example crews, loadable from the sidebar. Loading one drops it onto
// the canvas; the user can then Save it to persist to the database.
export interface CrewTemplate {
  key: string;
  emoji: string;
  name: string;
  description: string;
  graph: CrewGraph;
}

// A dummy inventory PDF: just a list of cards (names + set), with NO prices or
// sales figures. The agents look those up online. Replace this Data node by
// uploading your own PDF in the inspector.
const INVENTORY = `TRADING CARD INVENTORY (dummy)

#  | Card                          | Set
1  | Charizard VMAX                | Champion's Path
2  | Umbreon VMAX Alt Art          | Evolving Skies
3  | Blue-Eyes White Dragon        | LOB 1st Edition
4  | Monkey D. Luffy (Leader)      | OP-01
5  | Liliana of the Veil           | Innistrad
6  | Rayquaza VMAX                 | Evolving Skies
7  | Lugia V Alt Art               | Silver Tempest
8  | Pikachu Illustrator           | Promo`;

function tradingCardCrew(): CrewGraph {
  const nodes: FlowNode[] = [
    {
      id: "tc_data",
      type: "data",
      position: { x: 40, y: 80 },
      data: {
        kind: "data",
        label: "Inventory (PDF)",
        sourceType: "file",
        fileName: "inventory.pdf",
        content: INVENTORY,
        status: "idle",
      },
    },
    {
      id: "tc_researcher",
      type: "agent",
      position: { x: 330, y: 40 },
      data: {
        kind: "agent",
        role: "Market Researcher",
        goal: "Look up each card's current price and recent sales volume online.",
        backstory:
          "You research live marketplace listings to find what a card sells for and how many have sold recently.",
        model: "llama3",
        // Web search so the researcher can fetch real prices and sales figures.
        tools: ["web_search"],
        allowDelegation: false,
        status: "idle",
      },
    },
    {
      id: "tc_analyst",
      type: "agent",
      position: { x: 630, y: 40 },
      data: {
        kind: "agent",
        role: "Sales Analyst",
        goal: "Filter cards by sales volume thresholds accurately.",
        backstory: "You are precise with numbers and never include items below the cutoff.",
        model: "llama3",
        tools: [],
        allowDelegation: false,
        status: "idle",
      },
    },
    {
      id: "tc_pricer",
      type: "agent",
      position: { x: 930, y: 40 },
      data: {
        kind: "agent",
        role: "Pricing Specialist",
        goal: "Recommend competitive selling prices from market data.",
        backstory: "You price items to sell quickly while maximizing return.",
        model: "llama3",
        tools: [],
        allowDelegation: false,
        status: "idle",
      },
    },
    {
      id: "tc_research",
      type: "task",
      position: { x: 330, y: 300 },
      data: {
        kind: "task",
        label: "Look up prices & sales",
        description:
          "For EACH card in the inventory list, use web_search to find (a) its current market/sold price and (b) approximately how many units have sold in the last {days} days (use recent sold listings as a proxy). Search one card at a time.",
        expectedOutput:
          "One line per card: Card | Est. Units Sold (last {days}d) | Market Price.",
        status: "idle",
      },
    },
    {
      id: "tc_filter",
      type: "task",
      position: { x: 630, y: 300 },
      data: {
        kind: "task",
        label: "Filter ≥ {min_units}",
        description:
          "From the researched data, list ONLY cards with at least {min_units} units sold in the last {days} days. Drop every card below that threshold.",
        expectedOutput:
          "A list of qualifying cards, each with its units sold (last {days}d) and market price.",
        status: "idle",
      },
    },
    {
      id: "tc_price",
      type: "task",
      position: { x: 930, y: 300 },
      data: {
        kind: "task",
        label: "Recommend prices",
        description:
          "For each qualifying card, recommend a selling price. Start from the researched market price and nudge it up for high-demand cards (more units sold = price at or slightly above market). Present a markdown table with columns: Card | Units Sold (last {days}d) | Market Price | Recommended Price.",
        expectedOutput:
          "A markdown table of qualifying cards with a recommended selling price for each.",
        status: "idle",
      },
    },
    {
      id: "tc_auditor",
      type: "agent",
      position: { x: 1230, y: 40 },
      data: {
        kind: "agent",
        role: "Verification Auditor",
        goal: "Independently verify the recommendations against live web data.",
        backstory:
          "You trust nothing without a second source. You cross-check every figure online before signing off.",
        model: "llama3",
        // Built-in, key-free web search (DuckDuckGo). No setup required.
        tools: ["web_search"],
        allowDelegation: false,
        status: "idle",
      },
    },
    {
      id: "tc_verify",
      type: "task",
      position: { x: 1230, y: 300 },
      data: {
        kind: "task",
        label: "Backup check (web)",
        description:
          "Independently web-search each recommended card to confirm it still sells well and that the recommended price is realistic against current listings. Do NOT trust the prior figures blindly — verify them. Flag any card whose price or sales volume looks off.",
        expectedOutput:
          "A verification table: Card | Recommended Price | Web Finding | Verdict (OK / Review), with a note on any discrepancy.",
        status: "idle",
      },
    },
  ];

  const edges = [
    // Data feeds the researcher.
    { id: "tc_e_data", source: "tc_data", target: "tc_researcher" },
    // Run order: research → filter → price → independent audit.
    { id: "tc_e_seq1", source: "tc_researcher", target: "tc_analyst", animated: true },
    { id: "tc_e_seq2", source: "tc_analyst", target: "tc_pricer", animated: true },
    { id: "tc_e_seq3", source: "tc_pricer", target: "tc_auditor", animated: true },
    // Task assignments.
    { id: "tc_e_t1", source: "tc_researcher", target: "tc_research" },
    { id: "tc_e_t2", source: "tc_analyst", target: "tc_filter" },
    { id: "tc_e_t3", source: "tc_pricer", target: "tc_price" },
    { id: "tc_e_t4", source: "tc_auditor", target: "tc_verify" },
  ];

  return {
    nodes,
    edges,
    inputs: [
      { key: "min_units", value: "1000" },
      { key: "days", value: "30" },
    ],
  };
}

function typescriptExplainerCrew(): CrewGraph {
  const nodes: FlowNode[] = [
    {
      id: "ts_researcher",
      type: "agent",
      position: { x: 80, y: 80 },
      data: {
        kind: "agent",
        role: "Researcher",
        goal: "Gather accurate, concise facts on the topic.",
        backstory: "You distill complex subjects into clear, verified bullet points.",
        model: "llama3",
        tools: [],
        allowDelegation: false,
        status: "idle",
      },
    },
    {
      id: "ts_writer",
      type: "agent",
      position: { x: 460, y: 80 },
      data: {
        kind: "agent",
        role: "Writer",
        goal: "Turn research into a polished, engaging article.",
        backstory: "You write clear, accessible prose for a general audience.",
        model: "llama3",
        tools: [],
        allowDelegation: false,
        status: "idle",
      },
    },
    {
      id: "ts_research",
      type: "task",
      position: { x: 80, y: 340 },
      data: {
        kind: "task",
        label: "Research",
        description:
          "List the 5 most important reasons software teams adopt TypeScript over plain JavaScript.",
        expectedOutput: "5 concise, accurate bullet points.",
        status: "idle",
      },
    },
    {
      id: "ts_write",
      type: "task",
      position: { x: 460, y: 340 },
      data: {
        kind: "task",
        label: "Write",
        description: "Using the research, write a 3-paragraph article on why teams adopt TypeScript.",
        expectedOutput: "A polished 3-paragraph article in markdown.",
        status: "idle",
      },
    },
  ];
  const edges = [
    { id: "ts_e_seq", source: "ts_researcher", target: "ts_writer", animated: true },
    { id: "ts_e_t1", source: "ts_researcher", target: "ts_research" },
    { id: "ts_e_t2", source: "ts_writer", target: "ts_write" },
  ];
  return { nodes, edges, inputs: [] };
}

// ---- Compact node builders (used by the complex pipeline below) ---------- //
function agentNode(
  id: string,
  x: number,
  y: number,
  role: string,
  goal: string,
  backstory: string,
  tools: string[] = [],
): FlowNode {
  return {
    id,
    type: "agent",
    position: { x, y },
    data: { kind: "agent", role, goal, backstory, model: "llama3", tools, allowDelegation: false, status: "idle" },
  };
}
function taskNode(
  id: string,
  x: number,
  y: number,
  label: string,
  description: string,
  expectedOutput: string,
): FlowNode {
  return {
    id,
    type: "task",
    position: { x, y },
    data: { kind: "task", label, description, expectedOutput, status: "idle" },
  };
}
function dataNode(id: string, x: number, y: number, label: string, content: string): FlowNode {
  return {
    id,
    type: "data",
    position: { x, y },
    data: { kind: "data", label, sourceType: "text", content, status: "idle" },
  };
}

const BRAND_VOICE = `BRAND VOICE GUIDELINES
- Tone: friendly, confident, jargon-free.
- Short paragraphs, active voice; address the reader as "you".
- Avoid hype words ("revolutionary", "game-changing").
- End with one practical takeaway.`;

// A deliberately rich crew: one agent (Content Lead) runs TWO tasks, the flow
// FORKS from the outline into parallel SEO + fact-check branches that JOIN back
// at assembly, two agents use web search, a Data node supplies brand voice, and
// two runtime inputs ({topic}, {audience}) parameterize the work.
function contentPipelineCrew(): CrewGraph {
  const nodes: FlowNode[] = [
    dataNode("cp_brand", 40, 340, "Brand Voice", BRAND_VOICE),

    agentNode(
      "cp_researcher",
      300,
      60,
      "Researcher",
      "Gather sourced facts on the topic from the live web.",
      "You dig up accurate, current information and always cite sources.",
      ["web_search"],
    ),
    agentNode(
      "cp_lead",
      580,
      60,
      "Content Lead",
      "Shape research into an outline and then the final article.",
      "You own the piece end to end — structure first, full draft later.",
    ),
    agentNode(
      "cp_seo",
      860,
      60,
      "SEO Specialist",
      "Optimize the piece for search discovery.",
      "You know how readers search and which keywords win.",
    ),
    agentNode(
      "cp_fact",
      1140,
      60,
      "Fact Checker",
      "Independently verify the outline's claims online.",
      "You trust nothing without a second source.",
      ["web_search"],
    ),
    agentNode(
      "cp_editor",
      1000,
      520,
      "Editor",
      "Polish the final article for clarity and tone.",
      "You have a sharp eye for grammar, flow, and brand voice.",
    ),

    taskNode(
      "cp_t_research",
      300,
      280,
      "Research",
      "Research the topic '{topic}' for a {audience} audience. Use web_search to gather 5-7 key facts, recent developments, and credible sources. List each with its source.",
      "5-7 sourced bullet points about {topic}.",
    ),
    taskNode(
      "cp_t_outline",
      580,
      280,
      "Outline",
      "Using the research, create a structured outline on '{topic}' for a {audience} audience: a headline, 3-5 section headers, and a one-line note per section. Follow the brand voice.",
      "A headline plus a 3-5 section outline with notes.",
    ),
    taskNode(
      "cp_t_seo",
      860,
      280,
      "SEO plan",
      "From the outline, propose: 1 primary keyword, 5 secondary keywords, a meta description (<=155 chars), and a URL slug.",
      "Primary keyword, 5 secondary keywords, meta description, and slug.",
    ),
    taskNode(
      "cp_t_fact",
      1140,
      280,
      "Fact check",
      "Independently verify the key claims in the outline using web_search. Mark each claim Verified / Unclear / Incorrect with a source link.",
      "A list of claims, each with a verdict and a source.",
    ),
    taskNode(
      "cp_t_assemble",
      680,
      520,
      "Assemble article",
      "Write the full article on '{topic}' for a {audience} audience. Use your outline, weave in the SEO keywords naturally, and apply the fact-check corrections. Match the brand voice. 4-6 paragraphs.",
      "A complete 4-6 paragraph article in markdown.",
    ),
    taskNode(
      "cp_t_edit",
      1000,
      720,
      "Edit & polish",
      "Polish the article for clarity, grammar, flow, and tone. Keep it on-brand. Output the final clean version, then a one-line summary of what you changed.",
      "The final polished article plus a one-line change summary.",
    ),
  ];

  const edges = [
    // Data → the Content Lead (available to both of its tasks).
    { id: "cp_d", source: "cp_brand", target: "cp_lead" },
    // Agent → task assignments. Note the Content Lead owns TWO tasks.
    { id: "cp_a1", source: "cp_researcher", target: "cp_t_research" },
    { id: "cp_a2", source: "cp_lead", target: "cp_t_outline" },
    { id: "cp_a3", source: "cp_lead", target: "cp_t_assemble" },
    { id: "cp_a4", source: "cp_seo", target: "cp_t_seo" },
    { id: "cp_a5", source: "cp_fact", target: "cp_t_fact" },
    { id: "cp_a6", source: "cp_editor", target: "cp_t_edit" },
    // Task → task data flow: research → outline, then FORK to seo + fact,
    // which JOIN (with the outline) at assemble, then edit.
    { id: "cp_f1", source: "cp_t_research", target: "cp_t_outline", animated: true },
    { id: "cp_f2", source: "cp_t_outline", target: "cp_t_seo", animated: true },
    { id: "cp_f3", source: "cp_t_outline", target: "cp_t_fact", animated: true },
    { id: "cp_f4", source: "cp_t_seo", target: "cp_t_assemble", animated: true },
    { id: "cp_f5", source: "cp_t_fact", target: "cp_t_assemble", animated: true },
    { id: "cp_f6", source: "cp_t_outline", target: "cp_t_assemble", animated: true },
    { id: "cp_f7", source: "cp_t_assemble", target: "cp_t_edit", animated: true },
  ];

  return {
    nodes,
    edges,
    inputs: [
      { key: "topic", value: "why teams adopt TypeScript" },
      { key: "audience", value: "software developers" },
    ],
  };
}

export const CREW_TEMPLATES: CrewTemplate[] = [
  {
    key: "content-pipeline",
    emoji: "🛠️",
    name: "Content Production Pipeline",
    description:
      "Advanced: a researcher (web) → Content Lead outlines, the flow forks to parallel SEO + fact-check (web) branches that rejoin where the Content Lead assembles the article, then an editor polishes. One agent runs two tasks; uses a Brand Voice data node and {topic}/{audience} inputs.",
    graph: contentPipelineCrew(),
  },
  {
    key: "trading-cards",
    emoji: "🃏",
    name: "Trading Card Trends",
    description:
      "Reads a dummy PDF inventory (card names only), looks up each card's price and units sold online, keeps those with ≥ 1000 sold in the last 30 days, recommends a price, then an auditor independently verifies.",
    graph: tradingCardCrew(),
  },
  {
    key: "typescript-explainer",
    emoji: "📘",
    name: "TypeScript Explainer",
    description: "Researcher gathers facts; Writer turns them into a short article.",
    graph: typescriptExplainerCrew(),
  },
];
